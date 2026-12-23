import { after, NextRequest, NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import User from "@/models/user.model";
import connectDb from "@/lib/db";
import { isMailConfigured, sendMail } from "@/lib/mailer";
import { generateSecureOtp, hashOtpCode } from "@/lib/cryptoOtp";
import { rateLimiter, getClientIp, getRateLimitHeaders } from "@/lib/rateLimit";
import { passwordResetTemplate } from "@/lib/passwordResetTemplate";
import { normalizedResetEmail, passwordResetEligibility, RESET_COOLDOWN_SECONDS, RESET_EXPIRY_MS, RESET_MAX_ATTEMPTS, RESET_REQUEST_MESSAGE } from "@/lib/passwordReset";

export async function POST(req: NextRequest) {
  const ipCheck = rateLimiter.check(`ip:${getClientIp(req)}:password-reset-request`, 5, 15 * 60_000);
  if (!ipCheck.allowed) return NextResponse.json({ message: "Too many requests. Try again later." }, { status: 429, headers: getRateLimitHeaders(5, ipCheck.remaining, ipCheck.resetMs) });

  const body = await req.json().catch(() => null);
  const email = normalizedResetEmail(body?.email);
  if (!email) return NextResponse.json({ message: "Enter a valid email address." }, { status: 400 });
  const challengeId = randomUUID();
  const accepted = () => NextResponse.json({ challengeId, message: RESET_REQUEST_MESSAGE, retryAfter: RESET_COOLDOWN_SECONDS }, { status: 202 });
  const emailCheck = rateLimiter.check(`email:${email}:password-reset-request`, 3, 15 * 60_000);
  // Don't expose the existence, cooldown or provider status of an account.
  if (!emailCheck.allowed) return accepted();
  try {
    if (!await connectDb()) return accepted();
    if (!isMailConfigured()) return accepted(); // No simulated mail/reset bypass.
    const code = generateSecureOtp(6);
    const hash = await hashOtpCode(code);
    const now = new Date();
    const challenge = { challengeId, hash, requestedAt: now, expiresAt: new Date(now.getTime() + RESET_EXPIRY_MS), attempts: 0 };
    const user = await User.findOneAndUpdate({
      email, ...passwordResetEligibility,
      $and: [
        { $or: [{ passwordReset: { $exists: false } }, { "passwordReset.requestedAt": { $lte: new Date(now.getTime() - RESET_COOLDOWN_SECONDS * 1000) } }] },
        { $or: [{ "passwordReset.attempts": { $exists: false } }, { "passwordReset.attempts": { $lt: RESET_MAX_ATTEMPTS } }, { "passwordReset.expiresAt": { $lte: now } }] },
      ],
    }, { $set: { passwordReset: challenge } }, { returnDocument: "after" }).select("_id");
    // Move actual mail delivery out of response timing. Even a provider refusal
    // produces the same response, and the code is unusable until accepted.
    after(async () => {
      if (!user) return;
      const filter = { _id: user._id, ...passwordResetEligibility, "passwordReset.challengeId": challengeId };
      try {
        const template = passwordResetTemplate(code);
        const mail = await sendMail(email, template.subject, template.html, template.text);
        if (mail.success && mail.messageId && !mail.isSimulated) {
          await User.updateOne({ ...filter, "passwordReset.expiresAt": { $gt: new Date() } }, { $set: { "passwordReset.acceptedAt": new Date() } });
        }
        // Retain cooldown even if the provider refuses the email, but never accept it.
      } catch { /* Generic response; never record recipient, code, or provider payload. */ }
    });
  } catch { /* Generic response prevents account enumeration on provider or DB failure. */ }
  return accepted();
}
