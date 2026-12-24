import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { assertPhoneOtpConfigured, phoneOtpCapabilities, sendSmartOtp, verifySmartOtp } from "./fast2smsSmartOtp";
const fetchMock = vi.fn();
describe("Fast2SMS Smart OTP transport", () => {
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
    vi.stubEnv("PHONE_OTP_ENABLED", "true");
    vi.stubEnv("FAST2SMS_API_KEY", "fixture-secret");
    vi.stubEnv("FAST2SMS_OTP_ID", "sms-fixture-id");
    vi.stubEnv("FAST2SMS_WHATSAPP_OTP_ID", "");
  });
  afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });
  it("uses documented POST body and bare authorization header; no code returned", async () => {
    fetchMock.mockResolvedValue(Response.json({ return: true, status_code: 200, request_id: "fixture-send" }));
    expect(await sendSmartOtp("9999900001", "048213", "sms")).toBe("fixture-send");
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://www.fast2sms.com/dev/otp/send");
    expect(init.headers.authorization).toBe("fixture-secret");
    expect(init.redirect).toBe("error");
    expect(JSON.parse(init.body)).toEqual({ mobile: "9999900001", otp_id: "sms-fixture-id", otp_expiry: 5, otp: "048213" });
  });
  it("selects configured WhatsApp template without unofficial gateway or auto double-send", async () => {
    expect(phoneOtpCapabilities()).toEqual({ sms: true, whatsapp: false });
    await expect(sendSmartOtp("9999900001", "123456", "whatsapp")).rejects.toMatchObject({ status: 503 });
    expect(fetchMock).not.toHaveBeenCalled();
    vi.stubEnv("FAST2SMS_WHATSAPP_OTP_ID", "wa-fixture-id");
    fetchMock.mockResolvedValue(Response.json({ return: true, status_code: 200, request_id: "wa-fixture" }));
    await sendSmartOtp("9999900001", "123456", "whatsapp");
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).otp_id).toBe("wa-fixture-id");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
  it("disables sends/verification until explicitly enabled", async () => {
    vi.stubEnv("PHONE_OTP_ENABLED", "false");
    expect(phoneOtpCapabilities()).toEqual({ sms: false, whatsapp: false });
    expect(() => assertPhoneOtpConfigured("sms")).toThrow();
    await expect(verifySmartOtp("9999900001", "123456")).rejects.toMatchObject({ status: 503 });
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("requires exact successful business response and request ID even on HTTP 200", async () => {
    for (const data of [{ return: true, status_code: 200 }, { return: false, status_code: 200, request_id: "x" }, { return: true, status_code: 500, request_id: "x" }]) {
      fetchMock.mockResolvedValueOnce(Response.json(data));
      await expect(sendSmartOtp("9999900001", "123456", "sms")).rejects.toMatchObject({ status: 503 });
    }
  });
  it("validates only confirmed success and preserves leading zero", async () => {
    fetchMock.mockResolvedValueOnce(Response.json({ return: true, status_code: 200 }));
    expect(await verifySmartOtp("9999900001", "048213")).toBe(true);
    expect(fetchMock.mock.calls[0][0]).toBe("https://www.fast2sms.com/dev/otp/verify");
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ mobile: "9999900001", otp: "048213" });
    fetchMock.mockResolvedValueOnce(Response.json({ return: false, status_code: 400 }, { status: 400 }));
    expect(await verifySmartOtp("9999900001", "123456")).toBe(false);
    fetchMock.mockResolvedValueOnce(Response.json({ return: false, status_code: 200 }));
    await expect(verifySmartOtp("9999900001", "123456")).rejects.toMatchObject({ status: 503 });
  });
});
