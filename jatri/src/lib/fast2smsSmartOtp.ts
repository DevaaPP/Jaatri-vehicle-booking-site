import type { PhoneChannel } from "@/models/phoneOtpChallenge.model";

const BASE = "https://www.fast2sms.com/dev/otp";
export class PhoneOtpError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

function config(channel?: PhoneChannel) {
  const key = process.env.FAST2SMS_API_KEY?.trim();
  const id = channel === "whatsapp"
    ? process.env.FAST2SMS_WHATSAPP_OTP_ID?.trim()
    : process.env.FAST2SMS_OTP_ID?.trim();
  if (process.env.PHONE_OTP_ENABLED !== "true" || !key || key.startsWith("your_") ||
      (channel && (!id || id.startsWith("your_")))) {
    throw new PhoneOtpError(503, channel === "whatsapp"
      ? "WhatsApp verification is not available. Please use SMS or your email."
      : "Phone verification is temporarily unavailable. Please try again later or use your email.");
  }
  return { key, id };
}

export function phoneOtpCapabilities() {
  const available = (channel: PhoneChannel) => { try { config(channel); return true; } catch { return false; } };
  return { sms: available("sms"), whatsapp: available("whatsapp") };
}

export function assertPhoneOtpConfigured(channel?: PhoneChannel) {
  config(channel);
}

async function post(path: "send" | "verify", key: string, body: Record<string, unknown>) {
  try {
    const res = await fetch(`${BASE}/${path}`, {
      method: "POST",
      headers: { authorization: key, "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(8000),
      redirect: "error",
      cache: "no-store",
    });
    const data = await res.json();
    return { status: res.status, data };
  } catch {
    // Never log credentials, SMS contents, phone numbers or provider response bodies.
    throw new PhoneOtpError(503, "Verification service is temporarily unavailable. Please try again.");
  }
}

export async function sendSmartOtp(mobile: string, otp: string, channel: PhoneChannel) {
  const { key, id } = config(channel);
  // Custom code allows local challenge ownership checks. Smart OTP's verify
  // API checks the newest code for a phone, not a specific request ID.
  const { status, data } = await post("send", key, {
    mobile, otp_id: id, otp_expiry: 5, otp,
  });
  if (status !== 200 || data?.return !== true || data?.status_code !== 200 ||
      typeof data?.request_id !== "string" || !data.request_id) {
    throw new PhoneOtpError(503, "We couldn’t send a verification code. Please wait and try again.");
  }
  return data.request_id as string;
}

export async function verifySmartOtp(mobile: string, otp: string) {
  const { key } = config();
  const { status, data } = await post("verify", key, { mobile, otp });
  if (status === 200 && data?.return === true && data?.status_code === 200) return true;
  if ([400, 404].includes(status)) return false;
  throw new PhoneOtpError(503, "Verification service is temporarily unavailable. Request a new code.");
}
