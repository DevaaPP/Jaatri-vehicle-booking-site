import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sendMail } from "@/lib/mailer";

const { send } = vi.hoisted(() => ({ send: vi.fn() }));
vi.mock("resend", () => ({ Resend: class { emails = { send }; } }));

describe("email transport", () => {
  beforeEach(() => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("RESEND_API_KEY", "re_fixture");
    vi.stubEnv("RESEND_FROM_EMAIL", "Jaatri <noreply@notify.jaatri.in>");
    send.mockReset();
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "log").mockImplementation(() => {});
  });
  afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); });
  const mail = () => sendMail("fixture@example.invalid", "Verification", "<b>123456</b>");
  it("accepts only a provider message ID and uses the configured sender", async () => {
    send.mockResolvedValue({ data: { id: "fixture-message" }, error: null });
    expect(await mail()).toEqual({ success: true, messageId: "fixture-message" });
    expect(send).toHaveBeenCalledWith(expect.objectContaining({ from: "Jaatri <noreply@notify.jaatri.in>" }));
  });
  it("passes a plain text alternative when supplied", async () => {
    send.mockResolvedValue({ data: { id: "fixture-message" }, error: null });
    await sendMail("fixture@example.invalid", "Verification", "<b>123456</b>", "123456");
    expect(send).toHaveBeenCalledWith(expect.objectContaining({ text: "123456" }));
  });
  it.each(["RESEND_API_KEY", "RESEND_FROM_EMAIL"])("fails closed when %s is missing", async key => {
    vi.stubEnv(key, "");
    expect(await mail()).toMatchObject({ success: false });
    expect(send).not.toHaveBeenCalled();
  });
  it("does not mistake provider errors or missing IDs for delivery", async () => {
    send.mockResolvedValueOnce({ error: { message: "123456 fixture@example.invalid" }, data: null });
    send.mockResolvedValueOnce({ data: {}, error: null });
    send.mockRejectedValueOnce(new Error("123456"));
    for (let attempt = 0; attempt < 3; attempt++) expect(await mail()).toMatchObject({ success: false });
    expect(JSON.stringify(vi.mocked(console.warn).mock.calls)).not.toMatch(/123456|fixture@example/);
    expect(console.log).not.toHaveBeenCalled();
  });
  it("allows a development-only simulated response without writing OTPs to logs", async () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("RESEND_API_KEY", "");
    expect(await mail()).toEqual({ success: true, isSimulated: true });
    expect(send).not.toHaveBeenCalled();
    expect(console.log).not.toHaveBeenCalled();
  });
});
