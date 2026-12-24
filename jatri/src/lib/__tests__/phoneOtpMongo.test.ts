import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import mongoose from "mongoose";
import User from "@/models/user.model";
import PhoneOtpChallenge from "@/models/phoneOtpChallenge.model";
import PartnerBank from "@/models/partnerBank.model";
import connectDb from "@/lib/db";
import { completePhoneOtp, requestPhoneOtp, normalizePhoneForOtp } from "@/lib/phoneOtpChallenge";
import { POST as sendRoute } from "@/app/api/auth/phone/send-otp/route";
import { POST as linkRoute } from "@/app/api/auth/phone/link/route";
import { POST as bankRoute } from "@/app/api/partner/bank/route";

const uri = process.env.PHONE_OTP_FIXTURE_MONGO;
if (uri && !/^mongodb:\/\/127\.0\.0\.1:\d+\/phone_otp_fixture\?replicaSet=jafare$/.test(uri)) {
  throw new Error("Phone OTP tests require a disposable loopback replica set.");
}
const { auth, limit, sendProvider, verifyProvider, configured } = vi.hoisted(() => ({
  auth: vi.fn(), limit: vi.fn(), sendProvider: vi.fn(), verifyProvider: vi.fn(), configured: vi.fn(),
}));
vi.mock("@/auth", () => ({ auth }));
vi.mock("@/lib/phoneOtpLimits", () => ({ checkPhoneOtpLimits: limit }));
vi.mock("@/lib/fast2smsSmartOtp", async importOriginal => {
  const actual = await importOriginal<typeof import("@/lib/fast2smsSmartOtp")>();
  return { ...actual, assertPhoneOtpConfigured: configured, sendSmartOtp: sendProvider, verifySmartOtp: verifyProvider };
});
const req = (body: object) => new NextRequest("http://localhost/api/auth/phone/fixture", { method: "POST", body: JSON.stringify(body) });
let seq = 0;
const nextPhone = () => "9999" + String(++seq).padStart(6, "0");
const createUser = (data: object = {}) => User.create({ name: "Fixture", email: `fixture-${++seq}@example.invalid`, role: "user", isEmailVerified: true, ...data });
const actor = (id?: string) => auth.mockResolvedValue(id ? { user: { id, role: "user" } } : null);
const login = (mobile: string, previousChallengeId?: string) => requestPhoneOtp({ mobile, purpose: "login", channel: "sms", ip: "fixture", previousChallengeId });
const code = () => String(sendProvider.mock.lastCall?.[1] || "");
const completeLogin = (mobile: string, otp: string, challengeId: string) => completePhoneOtp({ mobile, otp, challengeId, purpose: "login", ip: "fixture" });

describe("strict Indian phone normalization", () => {
  it("accepts canonical and +91 forms, rejects invalid/truncated numbers", () => {
    expect(normalizePhoneForOtp("+91 9999900001")).toBe("9999900001");
    for (const invalid of ["1239999900001", "9999abc00001", "0000000000", "99999000011", {}, "+1 9999900001"]) {
      expect(() => normalizePhoneForOtp(invalid)).toThrow();
    }
  });
});
describe.skipIf(!uri)("Fast2SMS phone OTP against isolated MongoDB replica set", () => {
  beforeAll(async () => {
    vi.stubEnv("MONGODB_URI", uri!);
    expect(await connectDb()).toBeTruthy();
    await Promise.all([User.init(), PhoneOtpChallenge.init(), PartnerBank.init()]);
  }, 30_000);
  afterAll(async () => { await mongoose.disconnect(); vi.unstubAllEnvs(); });
  beforeEach(() => {
    actor();
    limit.mockReset().mockResolvedValue(undefined);
    configured.mockReset();
    sendProvider.mockReset().mockResolvedValue("fixture-provider-id");
    verifyProvider.mockReset().mockResolvedValue(true);
  });

  it("does not create an account before verification; accepts one login only", async () => {
    const mobile = nextPhone();
    const response = await sendRoute(req({ mobileNumber: mobile, purpose: "login" }));
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body).not.toHaveProperty("devOtp");
    expect(await User.findOne({ mobileNumber: mobile })).toBeNull();
    const challenge = await PhoneOtpChallenge.findById(mobile);
    expect(challenge?.codeHash).not.toEqual(code());
    expect(challenge?.providerRequestId).toBe("fixture-provider-id");
    const result = await completeLogin(mobile, code(), body.challengeId);
    expect(result).toMatchObject({ mobileNumber: mobile, isMobileVerified: true, role: "user" });
    const saved = await User.findById(result.id).select("+verifiedPhoneKey");
    expect(saved?.verifiedPhoneKey).toBe(mobile);
    await expect(completeLogin(mobile, code(), body.challengeId)).rejects.toMatchObject({ status: 400 });
    expect(verifyProvider).toHaveBeenCalledTimes(1);
  });

  it("binds link to signed-in owner and never consumes the same proof for another account", async () => {
    const a = await createUser(), b = await createUser(), mobile = nextPhone();
    expect((await sendRoute(req({ mobileNumber: mobile, purpose: "link" }))).status).toBe(401);
    actor(String(a._id));
    const response = await sendRoute(req({ mobileNumber: mobile, purpose: "link", actorId: String(b._id) }));
    expect(response.status).toBe(200);
    const body = await response.json();
    actor(String(b._id));
    expect((await linkRoute(req({ mobileNumber: mobile, challengeId: body.challengeId, otp: code() }))).status).toBe(400);
    expect(verifyProvider).not.toHaveBeenCalled();
    await expect(completeLogin(mobile, code(), body.challengeId)).rejects.toMatchObject({ status: 400 });
    actor(String(a._id));
    expect((await linkRoute(req({ mobileNumber: mobile, challengeId: body.challengeId, otp: code() }))).status).toBe(200);
    expect((await User.findById(a._id))?.mobileNumber).toBe(mobile);
    expect((await User.findById(b._id))?.mobileNumber).toBeUndefined();
    expect(await User.findById(b._id)).not.toBeNull();
  });

  it("rejects conflicting or duplicate existing identities without deletion", async () => {
    const mobile = nextPhone();
    const existing = await createUser({ mobileNumber: mobile, isMobileVerified: true });
    const actorUser = await createUser();
    actor(String(actorUser._id));
    expect((await sendRoute(req({ mobileNumber: mobile, purpose: "link" }))).status).toBe(409);
    expect(sendProvider).not.toHaveBeenCalled();
    expect(await User.findById(existing._id)).not.toBeNull();
    await createUser({ mobileNumber: "+91" + mobile, isMobileVerified: true });
    await expect(login(mobile)).rejects.toMatchObject({ status: 409 });
    expect(sendProvider).not.toHaveBeenCalled();
  });

  it("blocks staff and unverified bank-contact-only identity sign-in", async () => {
    const staffMobile = nextPhone();
    const staff = await createUser({ role: "support", mobileNumber: staffMobile, isMobileVerified: true });
    await expect(login(staffMobile)).rejects.toMatchObject({ status: 409 });
    actor(String(staff._id));
    expect((await sendRoute(req({ mobileNumber: nextPhone(), purpose: "link" }))).status).toBe(403);
    const bankMobile = nextPhone();
    await createUser({ role: "vendor", mobileNumber: bankMobile, isMobileVerified: false });
    await expect(login(bankMobile)).rejects.toMatchObject({ status: 409 });
    expect(sendProvider).not.toHaveBeenCalled();
  });

  it("counts five wrong attempts and never calls provider for mismatched local code", async () => {
    const mobile = nextPhone(), c = await login(mobile);
    const right = code(), wrong = right === "000000" ? "111111" : "000000";
    for (let i = 0; i < 5; i++) await expect(completeLogin(mobile, wrong, c.challengeId)).rejects.toMatchObject({ status: 400 });
    await expect(completeLogin(mobile, right, c.challengeId)).rejects.toMatchObject({ status: 400 });
    expect(verifyProvider).not.toHaveBeenCalled();
    expect((await PhoneOtpChallenge.findById(mobile))?.state).toBe("failed");
  });

  it("rejects expiry and stale challenge IDs; provider denial cannot mark verified", async () => {
    const mobile = nextPhone(), c = await login(mobile);
    await PhoneOtpChallenge.updateOne({ _id: mobile }, { expiresAt: new Date(Date.now() - 1000) });
    await expect(completeLogin(mobile, code(), c.challengeId)).rejects.toMatchObject({ status: 400 });
    const next = nextPhone(), fresh = await login(next);
    await expect(completeLogin(next, code(), c.challengeId)).rejects.toMatchObject({ status: 400 });
    verifyProvider.mockResolvedValueOnce(false);
    await expect(completeLogin(next, code(), fresh.challengeId)).rejects.toMatchObject({ status: 400 });
    expect(await User.findOne({ mobileNumber: next })).toBeNull();
  });

  it("only one simultaneous request/verify side effect wins", async () => {
    const mobile = nextPhone();
    const requests = await Promise.allSettled([login(mobile), login(mobile)]);
    const successful = requests.filter(x => x.status === "fulfilled");
    expect(successful).toHaveLength(1);
    expect(sendProvider).toHaveBeenCalledTimes(1);
    const c = successful[0]!.value;
    const confirmations = await Promise.allSettled([completeLogin(mobile, code(), c.challengeId), completeLogin(mobile, code(), c.challengeId)]);
    expect(confirmations.filter(x => x.status === "fulfilled")).toHaveLength(1);
    expect(verifyProvider).toHaveBeenCalledTimes(1);
    expect(await User.countDocuments({ mobileNumber: mobile })).toBe(1);
  });

  it("serializes simultaneous linking of two numbers to one account", async () => {
    const user = await createUser();
    const owner = String(user._id), m1 = nextPhone(), m2 = nextPhone();
    actor(owner);
    const first = await requestPhoneOtp({ mobile: m1, purpose: "link", channel: "sms", actorId: owner, ip: "fixture" });
    const firstCode = code();
    const second = await requestPhoneOtp({ mobile: m2, purpose: "link", channel: "sms", actorId: owner, ip: "fixture" });
    const secondCode = code();
    const results = await Promise.allSettled([
      completePhoneOtp({ mobile: m1, purpose: "link", otp: firstCode, challengeId: first.challengeId, actorId: owner, ip: "fixture" }),
      completePhoneOtp({ mobile: m2, purpose: "link", otp: secondCode, challengeId: second.challengeId, actorId: owner, ip: "fixture" }),
    ]);
    expect(results.filter(r => r.status === "fulfilled")).toHaveLength(1);
    const saved = await User.findById(owner).select("+verifiedPhoneKey");
    expect([m1, m2]).toContain(saved?.mobileNumber);
    expect(saved?.verifiedPhoneKey).toBe(saved?.mobileNumber);
  });

  it("invalidates a pending link if the account security version changes", async () => {
    const user = await createUser(), mobile = nextPhone(), owner = String(user._id);
    const pending = await requestPhoneOtp({ mobile, purpose: "link", channel: "sms", actorId: owner, ip: "fixture" });
    await User.updateOne({ _id: owner }, { $inc: { sessionVersion: 1 } });
    await expect(completePhoneOtp({ mobile, purpose: "link", otp: code(), challengeId: pending.challengeId, actorId: owner, ip: "fixture" })).rejects.toMatchObject({ status: 409 });
    expect((await User.findById(owner))?.isMobileVerified).toBe(false);
  });

  it("prevents bank contact edits from mutating a verified account phone", async () => {
    const mobile = nextPhone(), bankMobile = nextPhone();
    const vendor = await createUser({ role: "vendor", mobileNumber: mobile, verifiedPhoneKey: mobile, isMobileVerified: true });
    actor(String(vendor._id));
    const res = await bankRoute(req({ name: "Fixture Vendor", account: "1234567890", ifsc: "SBIN0001234", upi: "", mobileNumber: bankMobile }));
    expect(res.status).toBe(200);
    const updated = await User.findById(vendor._id).select("+verifiedPhoneKey");
    expect(updated?.mobileNumber).toBe(mobile);
    expect(updated?.verifiedPhoneKey).toBe(mobile);
    expect((await PartnerBank.findOne({ owner: vendor._id }))?.mobileNumber).toBe(bankMobile);
  });
});
