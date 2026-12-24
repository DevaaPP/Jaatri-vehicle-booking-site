import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { checkPhoneOtpLimits } from "./phoneOtpLimits";
const { getRedis, evalMock } = vi.hoisted(() => ({ getRedis: vi.fn(), evalMock: vi.fn() }));
vi.mock("./redis", () => ({ getRedis }));
describe("distributed phone OTP limits", () => {
  beforeEach(() => {
    vi.stubEnv("PHONE_OTP_DAILY_SEND_LIMIT", "100");
    evalMock.mockReset().mockResolvedValue(1);
    getRedis.mockReset().mockReturnValue({ eval: evalMock });
  });
  afterEach(() => vi.unstubAllEnvs());
  it("checks phone cooldown, phone/IP/account and global cap in one atomic Redis operation", async () => {
    await checkPhoneOtpLimits("send", "9999900001", "127.0.0.1", "fixture-account");
    expect(evalMock).toHaveBeenCalledTimes(1);
    const [script, keys, args] = evalMock.mock.calls[0];
    expect(script).toContain('redis.call("INCR"');
    expect(script).toContain('redis.call("EXPIRE"');
    expect(keys).toContain("phone-otp:v1:daily");
    expect(JSON.stringify(keys)).not.toContain("9999900001");
    expect(args).toEqual([1, 60, 3, 600, 8, 600, 100, 86400, 5, 900]);
  });
  it("fails closed when Redis is missing or errors and rejects exhausted limit", async () => {
    getRedis.mockReturnValueOnce(null);
    await expect(checkPhoneOtpLimits("send", "9999900001", "127.0.0.1")).rejects.toMatchObject({ status: 503 });
    evalMock.mockRejectedValueOnce(new Error("offline"));
    await expect(checkPhoneOtpLimits("send", "9999900001", "127.0.0.1")).rejects.toMatchObject({ status: 503 });
    evalMock.mockResolvedValueOnce(0);
    await expect(checkPhoneOtpLimits("verify", "9999900001", "127.0.0.1")).rejects.toMatchObject({ status: 429 });
  });
});
