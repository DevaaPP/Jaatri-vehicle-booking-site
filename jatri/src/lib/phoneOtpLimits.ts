import { createHash } from "node:crypto";
import { getRedis } from "./redis";
import { PhoneOtpError } from "./fast2smsSmartOtp";

// Check every limit before incrementing ANY of them. Expiry is set in the
// same Redis operation; no per-instance or unbounded fallback for paid SMS.
const script = `
for i=1,#KEYS do
  local count=tonumber(redis.call("GET",KEYS[i]) or "0")
  if count>=tonumber(ARGV[(i-1)*2+1]) then return 0 end
end
for i=1,#KEYS do
  local count=redis.call("INCR",KEYS[i])
  if count==1 then redis.call("EXPIRE",KEYS[i],tonumber(ARGV[(i-1)*2+2])) end
end
return 1`;

function hashed(s: string) {
  return createHash("sha256").update(s).digest("hex");
}
type Limit = { key: string; count: number; seconds: number };
export async function checkPhoneOtpLimits(action: "send" | "verify", phone: string, ip: string, owner?: string | null) {
  const redis = getRedis();
  if (!redis) throw new PhoneOtpError(503, "Verification is temporarily unavailable. Please try again later.");
  const configured = Number(process.env.PHONE_OTP_DAILY_SEND_LIMIT || "100");
  if (!Number.isSafeInteger(configured) || configured < 1 || configured > 100000) {
    throw new PhoneOtpError(503, "Verification is temporarily unavailable.");
  }
  const key = (name: string, value: string) => `phone-otp:v1:${action}:${name}:${hashed(value)}`;
  const limits: Limit[] = action === "send" ? [
    { key: key("cooldown", phone), count: 1, seconds: 60 },
    { key: key("phone", phone), count: 3, seconds: 600 },
    { key: key("ip", ip), count: 8, seconds: 600 },
    { key: "phone-otp:v1:daily", count: configured, seconds: 86400 },
  ] : [
    { key: key("phone", phone), count: 10, seconds: 900 },
    { key: key("ip", ip), count: 25, seconds: 900 },
  ];
  if (owner) limits.push({ key: key("account", owner), count: action === "send" ? 5 : 12, seconds: 900 });
  let result: unknown;
  try {
    result = await redis.eval(script, limits.map(l => l.key), limits.flatMap(l => [l.count, l.seconds]));
  } catch {
    throw new PhoneOtpError(503, "Verification is temporarily unavailable. Please try again later.");
  }
  if (result !== 1) throw new PhoneOtpError(429, "Too many verification requests. Please wait before trying again.");
}
