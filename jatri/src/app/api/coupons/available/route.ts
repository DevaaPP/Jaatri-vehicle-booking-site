import { NextResponse } from "next/server";
import { auth } from "@/auth";
import connectDb from "@/lib/db";
import { rateLimiter } from "@/lib/rateLimit";
import Coupon from "@/models/coupon.model";
import { couponWindow, isFirstRideOfferEligible } from "@/lib/coupons/redemption.server";

const headers = { "Cache-Control": "private, no-store" };

export async function GET() {
  try {
    const session = await auth();
    if (!session?.user?.id) return NextResponse.json({ success: false }, { status: 401, headers });
    if (!rateLimiter.check(`coupon:available:${session.user.id}`, 20, 60_000).allowed) {
      return NextResponse.json({ success: false }, { status: 429, headers });
    }
    if (!(await connectDb())) return NextResponse.json({ success: false }, { status: 503, headers });
    if (!(await isFirstRideOfferEligible(session.user.id))) return NextResponse.json({ success: true, offers: [] }, { headers });
    const offers = await Coupon.find(couponWindow()).select("-_id code title description discountType discountValue maximumDiscount endsAt")
      .sort({ startsAt: -1, code: 1 }).limit(10).lean();
    return NextResponse.json({ success: true, offers }, { headers });
  } catch (error) {
    console.warn("Coupon discovery unavailable", error);
    return NextResponse.json({ success: false }, { status: 503, headers });
  }
}
