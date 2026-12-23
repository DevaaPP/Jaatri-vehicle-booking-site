import { NextRequest, NextResponse } from "next/server";
import User from "@/models/user.model";
import connectDb from "@/lib/db";
import { verifyOtpCode } from "@/lib/cryptoOtp";
import { rateLimiter, getClientIp, getRateLimitHeaders } from "@/lib/rateLimit";

export async function POST(req: NextRequest) {
  try {
    const clientIp = getClientIp(req);
    const ipCheck = rateLimiter.check(`ip:${clientIp}:verify-email-otp`, 10, 5 * 60 * 1000);
    if (!ipCheck.allowed) {
      return NextResponse.json({ message: "Too many attempts. Please wait." },
        { status: 429, headers: getRateLimitHeaders(10, ipCheck.remaining, ipCheck.resetMs) });
    }

    const body = await req.json().catch(() => null);
    if (!body || typeof body.email !== "string" || typeof body.otp !== "string" ||
        !/^\d{6}$/.test(body.otp.trim()) || body.email.length > 254 ||
        typeof body.challengeId !== "string" || !/^[0-9a-f-]{36}$/i.test(body.challengeId)) {
      return NextResponse.json({ message: "Enter your email and six-digit verification code." }, { status: 400 });
    }
    const email = body.email.trim().toLowerCase();
    const code = body.otp.trim();
    const emailLimitKey = `email:${email}:verify-email-otp`;
    const emailCheck = rateLimiter.check(emailLimitKey, 5, 5 * 60 * 1000);
    if (!emailCheck.allowed) {
      return NextResponse.json({ message: "Too many attempts. Please wait before trying again." }, { status: 429 });
    }
    if (!await connectDb()) {
      return NextResponse.json({ message: "Verification is temporarily unavailable." }, { status: 503 });
    }
    // Reserve an attempt before comparing the hash. The database enforces the
    // maximum across concurrent requests and Vercel instances.
    const now = new Date();
    const user = await User.findOneAndUpdate({
      email, role: "user", emailAuthMethod: { $ne: "google" }, isEmailVerified: { $ne: true },
      isMobileVerified: { $ne: true }, mobileNumber: { $in: [null, ""] },
      "emailRegistration.challengeId": body.challengeId,
      "emailRegistration.acceptedAt": { $type: "date" },
      "emailRegistration.expiresAt": { $gt: now },
      "emailRegistration.attempts": { $lt: 5 },
    }, { $inc: { "emailRegistration.attempts": 1 } }, { returnDocument: "after" }).select("+emailRegistration");
    const challenge = user?.emailRegistration;
    if (!user || !challenge) {
      return NextResponse.json({ message: "No active verification code. Request a new code when available." }, { status: 410 });
    }
    if (!/^\$2[aby]\$\d{2}\$/.test(challenge.hash) || !await verifyOtpCode(code, challenge.hash)) {
      return NextResponse.json({
        message: challenge.attempts >= 5
          ? "Too many incorrect attempts. Wait for the code to expire before requesting another."
          : "Incorrect verification code. Please try again.",
      }, { status: 401 });
    }
    // Atomically consume exactly the challenge matched above. A newer signup,
    // concurrent successful verification, or Google sign-in cannot be overwritten.
    const updated = await User.findOneAndUpdate({
      _id: user._id, role: "user", emailAuthMethod: { $ne: "google" }, isEmailVerified: { $ne: true },
      isMobileVerified: { $ne: true }, mobileNumber: { $in: [null, ""] },
      "emailRegistration.hash": challenge.hash,
      "emailRegistration.expiresAt": { $gt: new Date() },
    }, {
      $set: { isEmailVerified: true, emailAuthMethod: "password", password: challenge.passwordHash, name: challenge.name },
      $unset: { emailRegistration: 1 },
    }, { returnDocument: "after" }).select("_id name email role");
    if (!updated) {
      return NextResponse.json({ message: "Verification changed. Sign in or request a new code." }, { status: 409 });
    }
    rateLimiter.reset(emailLimitKey);
    return NextResponse.json({
      message: "Email verified successfully",
      user: { id: updated._id, name: updated.name, email: updated.email, role: updated.role },
    });
  } catch {
    console.error("Email verification failed.");
    return NextResponse.json({ message: "Verification is temporarily unavailable. Please try again." }, { status: 500 });
  }
}
