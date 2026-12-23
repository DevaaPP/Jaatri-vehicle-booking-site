import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import User from "@/models/user.model";
import connectDb from "@/lib/db";
import { passwordPolicy } from "@/lib/passwordPolicy";
import { verifyOtpCode } from "@/lib/cryptoOtp";
import { rateLimiter, getClientIp } from "@/lib/rateLimit";
import { DUMMY_BCRYPT_HASH, normalizedResetEmail, passwordResetEligibility, RESET_INVALID_MESSAGE, RESET_MAX_ATTEMPTS } from "@/lib/passwordReset";

const invalid = () => NextResponse.json({ message: RESET_INVALID_MESSAGE }, { status: 401 });
export async function POST(req: NextRequest) {
  const ipCheck = rateLimiter.check(`ip:${getClientIp(req)}:password-reset-confirm`, 15, 5 * 60_000);
  if (!ipCheck.allowed) return NextResponse.json({ message: "Too many attempts. Try again later." }, { status: 429 });
  const body = await req.json().catch(() => null);
  const email = normalizedResetEmail(body?.email);
  if (!email || typeof body?.code !== "string" || !/^\d{6}$/.test(body.code.trim()) ||
      typeof body.challengeId !== "string" || !/^[0-9a-f-]{36}$/i.test(body.challengeId) ||
      typeof body.password !== "string") return NextResponse.json({ message: "Enter your email, six-digit code and new password." }, { status: 400 });
  const policy = passwordPolicy(body.password);
  if (!policy.valid) return NextResponse.json({ message: policy.message }, { status: 400 });
  const emailCheck = rateLimiter.check(`email:${email}:password-reset-confirm`, 10, 10 * 60_000);
  if (!emailCheck.allowed) return invalid();
  try {
    if (!await connectDb()) return invalid();
    // Reserve a bounded attempt atomically across processes before bcrypt.
    const filter = {
      email, ...passwordResetEligibility,
      "passwordReset.challengeId": body.challengeId,
      "passwordReset.acceptedAt": { $type: "date" },
      "passwordReset.expiresAt": { $gt: new Date() },
      "passwordReset.attempts": { $lt: RESET_MAX_ATTEMPTS },
    };
    const user = await User.findOneAndUpdate(filter, { $inc: { "passwordReset.attempts": 1 } }, { returnDocument: "after" }).select("+passwordReset");
    const reset = user?.passwordReset;
    const hasValidHash = !!reset && /^\$2[aby]\$\d{2}\$/.test(reset.hash);
    const matches = await verifyOtpCode(body.code, hasValidHash ? reset!.hash : DUMMY_BCRYPT_HASH);
    if (!user || !reset || !hasValidHash || !matches) return invalid();
    const password = await bcrypt.hash(body.password, 10);
    // Same challenge and original authentication method must still match.
    // Consume and update password/session version in one irreversible DB operation.
    const changed = await User.updateOne({
      _id: user._id, ...passwordResetEligibility,
      "passwordReset.challengeId": reset.challengeId, "passwordReset.hash": reset.hash,
      "passwordReset.acceptedAt": { $type: "date" }, "passwordReset.expiresAt": { $gt: new Date() },
    }, { $set: { password, emailAuthMethod: "password" }, $inc: { sessionVersion: 1 }, $unset: { passwordReset: 1 } });
    if (changed.modifiedCount !== 1) return invalid();
    rateLimiter.reset(`email:${email}:login`);
    return NextResponse.json({ message: "Your password has been reset. Sign in with your new password." });
  } catch { return invalid(); }
}
