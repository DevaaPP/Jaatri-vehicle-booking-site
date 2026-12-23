import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import User from "@/models/user.model";
import connectDb from "@/lib/db";
import { POST as register } from "@/app/api/auth/register/route";
import { POST as verify } from "@/app/api/auth/verify-otp/route";

const uri = process.env.EMAIL_OTP_FIXTURE_MONGO;
if (uri && !/^mongodb:\/\/127\.0\.0\.1:\d+\/email_otp_fixture$/.test(uri)) {
  throw new Error("Email OTP tests require a disposable loopback database.");
}
const { sendMail, configured, check } = vi.hoisted(() => ({
  sendMail: vi.fn(), configured: vi.fn(), check: vi.fn(),
}));
vi.mock("@/lib/mailer", () => ({ sendMail, isMailConfigured: configured }));
vi.mock("@/lib/rateLimit", () => ({
  getClientIp: () => "127.0.0.1", rateLimiter: { check, reset: vi.fn() }, getRateLimitHeaders: () => ({}),
}));

const request = (path: string, body: object) => new NextRequest(`http://localhost/api/auth/${path}`, {
  method: "POST", body: JSON.stringify(body),
});
let seq = 0;
const email = () => `fixture-${++seq}@example.invalid`;
const password = "FixturePassword123!";
const signup = (address: string, pw = password) => register(request("register", { name: "Fixture", email: address, password: pw }));
const confirm = (address: string, otp: string, challengeId: string) => verify(request("verify-otp", { email: address, otp, challengeId }));
const readCode = () => />(\d{6})</.exec(sendMail.mock.lastCall?.[2] || "")?.[1] || "";

describe.skipIf(!uri)("email registration against isolated MongoDB", () => {
  beforeAll(async () => {
    vi.stubEnv("MONGODB_URI", uri!);
    vi.stubEnv("NODE_ENV", "production");
    expect(await connectDb()).toBeTruthy();
    await User.init();
  }, 30_000);
  afterAll(async () => { await mongoose.disconnect(); vi.unstubAllEnvs(); });
  beforeEach(() => {
    sendMail.mockReset();
    sendMail.mockResolvedValue({ success: true, messageId: "fixture-mail" });
    configured.mockReturnValue(true);
    check.mockReturnValue({ allowed: true });
  });
  it("rejects weak new passwords before sending or persisting a challenge", async () => {
    for (const invalid of ["short123!", "GreenHill1!", "greenhills1!", "GREENHILLS1!", "GreenHills!!", "GreenHills12", "password1234", "passwordpassword", "🌿".repeat(19)]) {
      const address = email();
      expect((await signup(address, invalid)).status).toBe(400);
      expect(await User.findOne({ email: address })).toBeNull();
    }
    expect(sendMail).not.toHaveBeenCalled();
  });
  it("accepts a unique twelve-character password meeting all checklist rules", async () => {
    const address = email();
    expect((await signup(address, "GreenHills1!")).status).toBe(201);
    expect(sendMail).toHaveBeenCalledTimes(1);
  });
  it("does not create a registration if mail configuration is missing", async () => {
    const address = email();
    configured.mockReturnValue(false);
    expect((await signup(address)).status).toBe(503);
    expect(await User.findOne({ email: address })).toBeNull();
    expect(sendMail).not.toHaveBeenCalled();
  });
  it("does not report success on a simulated or rejected send", async () => {
    for (const result of [{ success: false }, { success: true, isSimulated: true }, { success: true }]) {
      const address = email();
      sendMail.mockResolvedValueOnce(result);
      const response = await signup(address);
      expect(response.status).toBe(503);
      expect(await response.json()).not.toHaveProperty("devOtp");
      const user = await User.findOne({ email: address }).select("+emailRegistration");
      expect(user?.emailRegistration).toBeUndefined();
      expect(user?.password).toBeUndefined();
      expect(user?.isEmailVerified).toBe(false);
    }
  });
  it("holds the password inactive and hides challenge data until verified once", async () => {
    const address = email();
    const response = await signup(address.toUpperCase());
    expect(response.status).toBe(201);
    const body = await response.json();
    const code = readCode();
    expect(code).toMatch(/^\d{6}$/);
    expect(body).not.toHaveProperty("devOtp");
    expect(sendMail.mock.lastCall?.[1]).toContain("Jaatri");
    const pending = await User.findOne({ email: address }).select("+emailRegistration");
    expect(pending?.password).toBeUndefined();
    expect(pending?.emailRegistration?.hash).not.toEqual(code);
    expect((await User.findOne({ email: address }))?.emailRegistration).toBeUndefined();
    const results = await Promise.all([confirm(address, code, body.challengeId), confirm(address, code, body.challengeId)]);
    expect(results.map(r => r.status).filter(status => status === 200)).toHaveLength(1);
    const verified = await User.findOne({ email: address }).select("+emailRegistration");
    expect(verified?.isEmailVerified).toBe(true);
    expect(verified?.emailAuthMethod).toBe("password");
    expect(await bcrypt.compare(password, verified!.password!)).toBe(true);
    expect(verified?.emailRegistration).toBeUndefined();
    expect((await confirm(address, code, body.challengeId)).status).toBe(410);
  });
  it("rejects a shared phone code, stale challenge ID, and expired challenge", async () => {
    const address = email();
    const response = await signup(address);
    const { challengeId } = await response.json();
    const code = readCode();
    const fakePhoneCode = code === "999999" ? "888888" : "999999";
    await User.updateOne({ email: address }, { $set: { otp: fakePhoneCode, otpExpiresAt: new Date(Date.now() + 600_000) } });
    expect((await confirm(address, fakePhoneCode, challengeId)).status).toBe(401);
    expect((await confirm(address, code, "11111111-1111-1111-1111-111111111111")).status).toBe(410);
    await User.updateOne({ email: address }, { $set: { "emailRegistration.expiresAt": new Date(0) } });
    expect((await confirm(address, code, challengeId)).status).toBe(410);
    expect((await User.findOne({ email: address }))?.isEmailVerified).toBe(false);
  });
  it("enforces persistent cooldown and attempt cap, including parallel attempts", async () => {
    const address = email();
    const { challengeId } = await (await signup(address)).json();
    const code = readCode();
    expect((await signup(address)).status).toBe(429);
    const wrong = code === "999999" ? "888888" : "999999";
    const results = await Promise.all(Array.from({ length: 8 }, () => confirm(address, wrong, challengeId)));
    expect(results.filter(r => r.status === 401)).toHaveLength(5);
    expect(results.filter(r => r.status === 410)).toHaveLength(3);
    expect((await confirm(address, code, challengeId)).status).toBe(410);
    await User.updateOne({ email: address }, { $set: { "emailRegistration.requestedAt": new Date(0) } });
    expect((await signup(address)).status).toBe(429);
  });
  it("cannot overwrite an existing verified or phone-linked user", async () => {
    for (const data of [{ isEmailVerified: true }, { emailAuthMethod: "google", isEmailVerified: true }, { emailAuthMethod: "google" }, { mobileNumber: "9999900000", isMobileVerified: true }, { role: "admin" }]) {
      const address = email();
      await User.create({ email: address, name: "Existing", password: "unchanged", ...data });
      expect((await signup(address)).status).toBe(409);
      expect((await User.findOne({ email: address }))?.password).toBe("unchanged");
    }
  });
  it("normalizes case and spacing and prevents duplicate concurrent registrations", async () => {
    const address = email();
    const responses = await Promise.all([signup(address), signup("  " + address.toUpperCase() + "  ")]);
    expect(responses.filter(response => response.status === 201)).toHaveLength(1);
    expect(responses.filter(response => [409, 429].includes(response.status))).toHaveLength(1);
    expect(await User.countDocuments({ email: address })).toBe(1);
    expect(sendMail).toHaveBeenCalledTimes(1);
  });
  it("warns a verified Google user to use the original sign-in method instead of creating a second account", async () => {
    const address = email();
    await User.create({ email: address, name: "Existing Google", isEmailVerified: true, emailAuthMethod: "google" });
    const response = await signup(address.toUpperCase());
    expect(response.status).toBe(409);
    expect((await response.json()).message).toContain("original sign-in method");
    expect(await User.countDocuments({ email: address })).toBe(1);
    expect(sendMail).not.toHaveBeenCalled();
  });
  it("resending rotates the challenge and invalidates an old code even if it matches", async () => {
    const address = email();
    const first = await (await signup(address)).json();
    await User.updateOne({ email: address }, { $set: { "emailRegistration.requestedAt": new Date(0) } });
    const second = await (await signup(address, "SecondPassword123!")).json();
    const code = readCode();
    expect(second.challengeId).not.toBe(first.challengeId);
    expect((await confirm(address, code, first.challengeId)).status).toBe(410);
    expect((await confirm(address, code, second.challengeId)).status).toBe(200);
    expect(await bcrypt.compare("SecondPassword123!", (await User.findOne({ email: address }))!.password!)).toBe(true);
  });
});
