import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "./route";
import { PhoneOtpError } from "@/lib/fast2smsSmartOtp";

const { auth, requestPhoneOtp } = vi.hoisted(() => ({ auth: vi.fn(), requestPhoneOtp: vi.fn() }));
vi.mock("@/auth", () => ({ auth }));
vi.mock("@/lib/phoneOtpChallenge", () => ({ requestPhoneOtp }));
vi.mock("@/lib/rateLimit", () => ({ getClientIp: () => "127.0.0.1" }));
const send = (body: object) => POST(new NextRequest("http://localhost/api/auth/phone/send-otp", {
  method: "POST", body: JSON.stringify(body),
}));
describe("phone send gateway", () => {
  beforeEach(() => {
    auth.mockReset().mockResolvedValue(null);
    requestPhoneOtp.mockReset().mockResolvedValue({ challengeId: "fixture", channel: "sms", resendAfter: 60, expiresIn: 300 });
  });
  afterEach(() => vi.restoreAllMocks());
  it("defaults to SMS and binds the login purpose without user-supplied owner", async () => {
    const result = await send({ mobileNumber: "9999911111", actorId: "attacker" });
    expect(result.status).toBe(200);
    expect(await result.json()).toEqual({ success: true, challengeId: "fixture", channel: "sms", resendAfter: 60, expiresIn: 300, message: "Verification code requested." });
    expect(requestPhoneOtp).toHaveBeenCalledWith(expect.objectContaining({ purpose: "login", actorId: undefined, channel: "sms" }));
  });
  it("uses authenticated owner for linking, not client actor ID", async () => {
    auth.mockResolvedValue({ user: { id: "fixture-owner" } });
    await send({ mobileNumber: "9999911111", purpose: "link", actorId: "attacker" });
    expect(requestPhoneOtp).toHaveBeenCalledWith(expect.objectContaining({ purpose: "link", actorId: "fixture-owner" }));
  });
  it("rejects invalid channel/purpose before dispatch", async () => {
    expect((await send({ mobileNumber: "9999911111", channel: "email" })).status).toBe(400);
    expect((await send({ mobileNumber: "9999911111", purpose: "reset" })).status).toBe(400);
    expect(requestPhoneOtp).not.toHaveBeenCalled();
  });
  it("returns safe service failures without raw provider messages or codes", async () => {
    requestPhoneOtp.mockRejectedValue(new PhoneOtpError(503, "Verification service is temporarily unavailable."));
    expect((await send({ mobileNumber: "9999911111" })).status).toBe(503);
    requestPhoneOtp.mockRejectedValue(new Error("private provider note"));
    const response = await send({ mobileNumber: "9999911111" });
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: "Verification is temporarily unavailable." });
  });
});
