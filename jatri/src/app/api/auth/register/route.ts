import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { randomUUID } from "node:crypto";
import User from "@/models/user.model";
import connectDb from "@/lib/db";
import { isMailConfigured, sendMail } from "@/lib/mailer";
import { passwordPolicy } from "@/lib/passwordPolicy";
import { emailRegistrationTemplate } from "@/lib/emailRegistrationTemplate";
import { generateSecureOtp, hashOtpCode } from "@/lib/cryptoOtp";
import { rateLimiter, getClientIp, getRateLimitHeaders } from "@/lib/rateLimit";

const unavailable = () => NextResponse.json(
  { message: "We couldn't send a verification code. Please try again later." }, { status: 503 }
);

export async function POST(req: NextRequest) {
  try {
    const clientIp = getClientIp(req);
    const ipCheck = rateLimiter.check(`ip:${clientIp}:register`, 5, 15 * 60 * 1000);
    if (!ipCheck.allowed) {
      return NextResponse.json({ message: "Too many registration attempts. Please try again later." },
        { status: 429, headers: getRateLimitHeaders(5, ipCheck.remaining, ipCheck.resetMs) });
    }

    const body = await req.json().catch(() => null);
    if (!body || typeof body.name !== "string" || typeof body.email !== "string" || typeof body.password !== "string") {
      return NextResponse.json({ message: "Name, email and password are required." }, { status: 400 });
    }
    const name = body.name.trim();
    const email = body.email.trim().toLowerCase();
    const password = body.password;
    if (!name || name.length > 100 || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return NextResponse.json({ message: "Enter a valid name and email address." }, { status: 400 });
    }
    const passwordCheck = passwordPolicy(password);
    if (!passwordCheck.valid) {
      return NextResponse.json({ message: passwordCheck.message }, { status: 400 });
    }
    const emailCheck = rateLimiter.check(`email:${email}:register`, 3, 15 * 60 * 1000);
    if (!emailCheck.allowed) {
      return NextResponse.json({ message: "Too many requests for this email. Please try again later." },
        { status: 429, headers: getRateLimitHeaders(3, emailCheck.remaining, emailCheck.resetMs) });
    }
    if (!await connectDb()) return unavailable();

    // Normalize and check for an existing identity before hashing a password
    // or reserving an OTP. The unique database index also guards concurrent creates.
    const existing = await User.findOne({ email }).select("_id role isEmailVerified isMobileVerified mobileNumber emailAuthMethod");
    if (existing && (existing.emailAuthMethod === "google" || existing.isEmailVerified || existing.isMobileVerified || existing.mobileNumber || existing.role !== "user")) {
      return NextResponse.json({
        message: "An account already exists for this email. Use your original sign-in method (Google or email/password). Do not create another account.",
      }, { status: 409 });
    }
    // Never create an account for an OTP that cannot be dispatched.
    if (!isMailConfigured() && process.env.NODE_ENV !== "development") return unavailable();

    const otp = generateSecureOtp(6);
    const [hash, passwordHash] = await Promise.all([hashOtpCode(otp), bcrypt.hash(password, 10)]);
    const now = new Date();
    const challengeId = randomUUID();
    const challenge = {
      challengeId, hash, passwordHash, name, requestedAt: now,
      expiresAt: new Date(now.getTime() + 10 * 60 * 1000), attempts: 0,
    };
    let userId;
    if (existing) {
      const updated = await User.findOneAndUpdate({
        _id: existing._id, isEmailVerified: { $ne: true }, isMobileVerified: { $ne: true },
        role: "user", emailAuthMethod: { $ne: "google" }, mobileNumber: { $in: [null, ""] },
        $and: [
          { $or: [
            { emailRegistration: { $exists: false } },
            { "emailRegistration.requestedAt": { $lte: new Date(now.getTime() - 30_000) } },
          ] },
          { $or: [
            { "emailRegistration.attempts": { $lt: 5 } },
            { "emailRegistration.attempts": { $exists: false } },
            { "emailRegistration.expiresAt": { $lte: now } },
          ] },
        ],
      }, { $set: { emailRegistration: challenge } }, { returnDocument: "after" }).select("_id");
      if (!updated) {
        return NextResponse.json({ message: "Please wait before requesting another verification code." }, { status: 429 });
      }
      userId = updated._id;
    } else {
      try {
        const created = await User.create({
          name, email, role: "user", isEmailVerified: false, emailRegistration: challenge,
        });
        userId = created._id;
      } catch (error) {
        if ((error as { code?: number })?.code === 11000) {
          return NextResponse.json({ message: "An account or registration already exists for this email. Use your original sign-in method or continue the existing registration." }, { status: 409 });
        }
        throw error;
      }
    }

    const currentChallenge = { _id: userId, isEmailVerified: { $ne: true }, "emailRegistration.hash": hash };
    const template = emailRegistrationTemplate(otp);
    const mailResult = await sendMail(email, template.subject, template.html, template.text)
      .catch(() => ({ success: false, isSimulated: false, messageId: undefined }));
    const devSimulation = process.env.NODE_ENV === "development" && mailResult.isSimulated === true;
    if (!mailResult.success || (!devSimulation && (!mailResult.messageId || mailResult.isSimulated))) {
      await User.updateOne(currentChallenge, { $unset: { emailRegistration: 1 } });
      return unavailable();
    }
    // Only an accepted current challenge may be verified.
    const accepted = await User.updateOne(currentChallenge,
      { $set: { "emailRegistration.acceptedAt": new Date() } });
    if (accepted.matchedCount !== 1) {
      return NextResponse.json({ message: "This request was superseded. Request a new code." }, { status: 409 });
    }
    return NextResponse.json({
      success: true,
      challengeId,
      message: "Verification code requested. Check your email.",
      ...(devSimulation ? { devOtp: otp } : {}),
    }, { status: 201 });
  } catch {
    console.error("Email registration failed.");
    return NextResponse.json({ message: "Registration is temporarily unavailable. Please try again." }, { status: 500 });
  }
}
