import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { requestPhoneOtp } from "@/lib/phoneOtpChallenge";
import { PhoneOtpError } from "@/lib/fast2smsSmartOtp";
import { getClientIp } from "@/lib/rateLimit";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const purpose = body.purpose === "link" ? "link" : body.purpose === "login" || body.purpose === undefined ? "login" : null;
    if (!purpose || (body.channel !== undefined && body.channel !== "sms" && body.channel !== "whatsapp")) {
      return NextResponse.json({ error: "Invalid verification request." }, { status: 400 });
    }
    const actorId = purpose === "link" ? (await auth())?.user?.id : undefined;
    const result = await requestPhoneOtp({
      mobile: body.mobileNumber, purpose, actorId,
      channel: body.channel === "whatsapp" ? "whatsapp" : "sms",
      previousChallengeId: typeof body.challengeId === "string" ? body.challengeId : undefined,
      ip: req.headers.get("x-vercel-forwarded-for") || getClientIp(req),
    });
    return NextResponse.json({ success: true, ...result, message: "Verification code requested." },
      { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const status = error instanceof PhoneOtpError ? error.status : 503;
    return NextResponse.json({ error: error instanceof PhoneOtpError ? error.message : "Verification is temporarily unavailable." },
      { status, headers: { "Cache-Control": "no-store" } });
  }
}
