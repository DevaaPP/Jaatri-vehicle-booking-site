import { randomUUID } from "node:crypto";
import mongoose, { type ClientSession } from "mongoose";
import connectDb from "./db";
import User from "@/models/user.model";
import PhoneOtpChallenge, { type PhoneChannel, type PhonePurpose } from "@/models/phoneOtpChallenge.model";
import { generateSecureOtp, hashOtpCode, verifyOtpCode } from "./cryptoOtp";
import { assertPhoneOtpConfigured, PhoneOtpError, sendSmartOtp, verifySmartOtp } from "./fast2smsSmartOtp";
import { checkPhoneOtpLimits } from "./phoneOtpLimits";

const TTL = 5 * 60_000;
const COOLDOWN = 60_000;
const MAX_ATTEMPTS = 5;
const accountFields = "_id name email role mobileNumber isMobileVerified isEmailVerified emailAuthMethod password sessionVersion +verifiedPhoneKey";

export function normalizePhoneForOtp(raw: unknown): string {
  if (typeof raw !== "string" || raw.length > 24 || !/^[+\d\s-]+$/.test(raw)) {
    throw new PhoneOtpError(400, "Enter a valid 10-digit Indian mobile number.");
  }
  const compact = raw.replace(/[\s-]/g, "");
  const digits = compact.startsWith("+91") ? compact.slice(3)
    : compact.length === 12 && compact.startsWith("91") ? compact.slice(2) : compact;
  if (!/^[6-9]\d{9}$/.test(digits)) throw new PhoneOtpError(400, "Enter a valid 10-digit Indian mobile number.");
  return digits;
}

function staff(role?: string) { return role === "admin" || role === "support"; }
function closedAccount(email?: string | null) { return typeof email === "string" && /^deleted_.+@anonymized\.ridenow\.in$/i.test(email); }
function duplicate(error: unknown) { return !!error && typeof error === "object" && "code" in error && error.code === 11000; }
function genericConflict() {
  return new PhoneOtpError(409, "This number cannot be linked or used for sign-in. Use your original sign-in method or contact support.");
}
function invalidCode() {
  return new PhoneOtpError(400, "Invalid or expired verification code. Request a new code if needed.");
}

async function ensureDb() {
  if (!(await connectDb())) throw new PhoneOtpError(503, "Verification is temporarily unavailable.");
  // The sparse verifiedPhoneKey index must exist before any new claim.
  await Promise.all([User.init(), PhoneOtpChallenge.init()]);
}

async function usersForPhone(phone: string, session?: ClientSession) {
  const q = User.find({
    $or: [
      { verifiedPhoneKey: phone },
      { mobileNumber: { $in: [phone, `91${phone}`, `+91${phone}`, `+91 ${phone}`] } },
    ],
  }).select(accountFields).limit(2);
  if (session) q.session(session);
  const matches = await q;
  if (matches.length > 1) throw genericConflict();
  return matches[0] ?? null;
}

function eligiblePhoneLogin(user: Awaited<ReturnType<typeof usersForPhone>>, phone: string) {
  if (!user) return true;
  if (staff(user.role) || closedAccount(user.email)) return false;
  if (user.isMobileVerified && normalizePhoneForOtp(user.mobileNumber) === phone) return true;
  // Existing legacy phone-only accounts can finish verification, but never
  // turn an unverified bank/contact number on a real email account into login.
  return user.role === "user" && !user.isEmailVerified && !user.emailAuthMethod && !user.password &&
    (user.email === `${phone}@ridenow.in` || user.email === `phone-${phone}@phone.jaatri.invalid`);
}

export async function requestPhoneOtp(input: {
  mobile: unknown; purpose: PhonePurpose; channel: PhoneChannel;
  actorId?: string; previousChallengeId?: string; ip: string;
}) {
  const phone = normalizePhoneForOtp(input.mobile);
  if (input.purpose === "link" && !input.actorId) throw new PhoneOtpError(401, "Sign in before verifying your mobile number.");
  assertPhoneOtpConfigured(input.channel);
  await checkPhoneOtpLimits("send", phone, input.ip, input.actorId);
  await ensureDb();

  const match = await usersForPhone(phone);
  let user = match;
  if (input.purpose === "link") {
    user = await User.findById(input.actorId).select(accountFields);
    if (!user || staff(user.role) || closedAccount(user.email)) throw new PhoneOtpError(403, "This account cannot use phone linking.");
    if (match && String(match._id) !== String(user._id)) throw genericConflict();
    if (user.isMobileVerified && user.mobileNumber) {
      if (normalizePhoneForOtp(user.mobileNumber) === phone) throw new PhoneOtpError(409, "This number is already verified.");
      throw new PhoneOtpError(409, "Contact support to change a verified number securely.");
    }
  } else if (!eligiblePhoneLogin(match, phone)) {
    throw genericConflict();
  }
  const userId = user ? String(user._id) : null;

  const now = new Date();
  const challengeId = randomUUID();
  const code = generateSecureOtp(6);
  const codeHash = await hashOtpCode(code);
  const expiresAt = new Date(now.getTime() + TTL);
  const resendOwner = input.purpose === "link"
    ? { purpose: "link" as const, userId }
    : { purpose: "login" as const, challengeId: input.previousChallengeId || "no-existing-challenge" };
  // One phone slot serializes concurrent sends/verification across all Vercel
  // instances. A fresh browser cannot replace a pending login challenge.
  try {
    const reserved = await PhoneOtpChallenge.findOneAndUpdate({
      _id: phone,
      $or: [
        { expiresAt: { $lte: now } },
        { state: { $in: ["failed", "consumed"] }, nextSendAt: { $lte: now } },
        { ...resendOwner, state: "pending", nextSendAt: { $lte: now } },
      ],
    }, {
      $set: {
        challengeId, purpose: input.purpose, userId, previousMobile: user?.mobileNumber ?? null,
        sessionVersion: user ? (user.sessionVersion ?? 0) : null, channel: input.channel, codeHash,
        expiresAt, nextSendAt: new Date(now.getTime() + COOLDOWN),
        cleanupAt: new Date(now.getTime() + 15 * 60_000),
        attempts: 0, state: "sending",
      },
      $unset: { providerRequestId: 1 },
    }, { upsert: true, returnDocument: "after" });
    if (!reserved) throw new PhoneOtpError(429, "A verification is in progress. Please wait.");
  } catch (error) {
    if (duplicate(error)) throw new PhoneOtpError(429, "A verification is already in progress. Please wait before requesting another code.");
    throw error;
  }

  try {
    const requestId = await sendSmartOtp(phone, code, input.channel);
    const result = await PhoneOtpChallenge.updateOne(
      { _id: phone, challengeId, state: "sending", expiresAt: { $gt: new Date() } },
      { $set: { state: "pending", providerRequestId: requestId } },
    );
    if (result.matchedCount !== 1) throw new PhoneOtpError(503, "Could not confirm the verification request. Please request a new code later.");
  } catch (error) {
    await PhoneOtpChallenge.updateOne({ _id: phone, challengeId, state: "sending" },
      { $set: { state: "failed" }, $unset: { codeHash: 1 } }).catch(() => {});
    throw error;
  }
  return { challengeId, channel: input.channel, resendAfter: 60, expiresIn: 300 };
}

export async function completePhoneOtp(input: {
  mobile: unknown; otp: unknown; challengeId: unknown; purpose: PhonePurpose;
  actorId?: string; ip: string;
}) {
  const phone = normalizePhoneForOtp(input.mobile);
  if (input.purpose === "link" && !input.actorId) throw new PhoneOtpError(401, "Sign in before verifying your mobile number.");
  if (typeof input.otp !== "string" || !/^\d{6}$/.test(input.otp) ||
      typeof input.challengeId !== "string" || !/^[\da-f-]{36}$/i.test(input.challengeId)) throw invalidCode();
  const challengeId = input.challengeId;
  const otp = input.otp;
  assertPhoneOtpConfigured();
  await checkPhoneOtpLimits("verify", phone, input.ip, input.actorId);
  await ensureDb();
  // Reserve one attempt atomically. No provider call can run in parallel
  // with another verification or a resend of this challenge.
  const selector = {
    _id: phone, challengeId, purpose: input.purpose,
    ...(input.purpose === "link" ? { userId: input.actorId } : {}),
  };
  const claimed = await PhoneOtpChallenge.findOneAndUpdate({
    ...selector, state: "pending", expiresAt: { $gt: new Date() }, attempts: { $lt: MAX_ATTEMPTS },
  }, { $inc: { attempts: 1 }, $set: { state: "verifying" } }, { returnDocument: "after" });
  if (!claimed) throw invalidCode();
  async function fail() {
    await PhoneOtpChallenge.updateOne({ ...selector, state: "verifying" },
      { $set: { state: "failed" }, $unset: { codeHash: 1 } }).catch(() => {});
  }
  if (!claimed.codeHash || !/^\$2[aby]\$\d{2}\$/.test(claimed.codeHash) ||
      !(await verifyOtpCode(otp, claimed.codeHash))) {
    const exhausted = claimed.attempts >= MAX_ATTEMPTS;
    await PhoneOtpChallenge.updateOne({ ...selector, state: "verifying" }, {
      $set: { state: exhausted ? "failed" : "pending" },
      ...(exhausted ? { $unset: { codeHash: 1 } } : {}),
    });
    throw invalidCode();
  }

  try {
    if (!(await verifySmartOtp(phone, otp))) throw invalidCode();
    // Provider verification happened exactly once outside the transaction.
    // A failed write never becomes an authenticated session.
    const session = await mongoose.startSession();
    try {
      return await session.withTransaction(async () => {
        const current = await PhoneOtpChallenge.findOne({
          ...selector, state: "verifying", expiresAt: { $gt: new Date() },
        }).session(session);
        if (!current) throw invalidCode();
        const match = await usersForPhone(phone, session);
        let target = match;
        if (input.purpose === "link") {
          target = await User.findById(input.actorId).select(accountFields).session(session);
          if (!target || staff(target.role) || closedAccount(target.email) || (match && String(match._id) !== String(target._id)) ||
              (target.mobileNumber ?? null) !== current.previousMobile ||
              (target.sessionVersion ?? 0) !== current.sessionVersion || target.isMobileVerified) throw genericConflict();
        } else {
          if (current.userId !== (match ? String(match._id) : null) ||
              !eligiblePhoneLogin(match, phone) ||
              (match && (match.sessionVersion ?? 0) !== current.sessionVersion)) throw genericConflict();
        }

        if (!target) {
          // Only create the phone-only account AFTER proven possession. The
          // reserved synthetic address is not an email credential.
          const [created] = await User.create([{
            name: "Rider", email: `phone-${phone}@phone.jaatri.invalid`,
            mobileNumber: phone, verifiedPhoneKey: phone, isMobileVerified: true,
            isEmailVerified: false, role: "user",
          }], { session });
          target = created;
        } else {
          const updated = await User.findOneAndUpdate({
            _id: target._id, role: { $nin: ["admin", "support"] },
          }, {
            $set: { mobileNumber: phone, verifiedPhoneKey: phone, isMobileVerified: true,
              ...(input.purpose === "login" && !target.email ? { email: `phone-${phone}@phone.jaatri.invalid` } : {}) },
            $unset: { otp: 1, otpExpiresAt: 1, otpFailedAttempts: 1, otpLockedUntil: 1 },
          }, { session, returnDocument: "after" });
          if (!updated) throw genericConflict();
          target = updated;
        }
        const consumed = await PhoneOtpChallenge.updateOne({ ...selector, state: "verifying" },
          { $set: { state: "consumed" }, $unset: { codeHash: 1 } }, { session });
        if (consumed.matchedCount !== 1) throw invalidCode();
        return {
          id: String(target._id), name: target.name, email: target.email, role: target.role,
          sessionVersion: target.sessionVersion ?? 0, mobileNumber: phone, isMobileVerified: true,
        };
      });
    } finally {
      await session.endSession();
    }
  } catch (error) {
    await fail();
    if (duplicate(error)) throw genericConflict();
    throw error;
  }
}
