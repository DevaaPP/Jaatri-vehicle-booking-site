import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { completePhoneOtp } from "@/lib/phoneOtpChallenge";
import { PhoneOtpError } from "@/lib/fast2smsSmartOtp";
import { getClientIp } from "@/lib/rateLimit";

export async function POST(req: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const body = await req.json().catch(() => ({}));
    const user = await completePhoneOtp({
      mobile: body.mobileNumber, otp: body.otp, challengeId: body.challengeId,
      purpose: "link", actorId: session.user.id,
      ip: req.headers.get("x-vercel-forwarded-for") || getClientIp(req),
    });
    return NextResponse.json({ success: true, user, message: "Mobile number verified successfully!" },
      { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const status = error instanceof PhoneOtpError ? error.status : 503;
    return NextResponse.json({ error: error instanceof PhoneOtpError ? error.message : "Verification is temporarily unavailable." },
      { status, headers: { "Cache-Control": "no-store" } });
  }
}
