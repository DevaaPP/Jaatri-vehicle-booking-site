import { vendorSplitRequired } from "@/lib/vendorFareSettlement";
import type { ClientSession, Types } from "mongoose";
import Coupon from "@/models/coupon.model";
import Booking from "@/models/booking.model";
import User from "@/models/user.model";
import type { IFareBreakdown } from "@/lib/fareEngine";
import { CouponUnavailable, couponCode, getAppliedCoupon, type AppliedCoupon } from "./pricing";

const VOID_STATUSES = ["cancelled", "expired", "no_drivers_available"] as const;
const eligibleRide = (userId: string) => ({
  user: userId,
  status: { $nin: VOID_STATUSES },
});

export function couponWindow(now = new Date()) {
  return { status: "published" as const, startsAt: { $lte: now }, endsAt: { $gt: now } };
}

/** No past completed, scheduled or live ride; cancelled/expired requests alone don't count. */
export async function isFirstRideOfferEligible(userId: string, session?: ClientSession) {
  const existing = Booking.exists(eligibleRide(userId));
  if (session) existing.session(session);
  return !(await existing);
}

export async function quoteFirstRideCoupon(input: Record<string, unknown>, userId: string, breakdown: IFareBreakdown) {
  const code = couponCode(input.couponCode);
  if (!code) return undefined;
  if (input.serviceMode === "logistics" || ["loading", "truck"].includes(breakdown.vehicleType)) {
    throw new CouponUnavailable("This offer is for a rider’s first passenger trip.");
  }
  const terms = await Coupon.findOne({ _id: code, ...couponWindow() }).lean();
  if (!terms) throw new CouponUnavailable("This code is invalid, expired, or paused.");
  if (!(await isFirstRideOfferEligible(userId))) {
    throw new CouponUnavailable("This offer is for new riders without an existing ride.");
  }
  return getAppliedCoupon(terms, breakdown, vendorSplitRequired(process.env.VENDOR_FARE_V1_ENABLED, breakdown));
}

/**
 * Serialize coupon attempts for the same rider in the SAME transaction that
 * inserts the booking. An aborted insert never consumes the offer.
 */
export async function claimFirstRideCoupon(
  userId: string,
  bookingId: Types.ObjectId,
  coupon: AppliedCoupon,
  breakdown: IFareBreakdown,
  session: ClientSession,
) {
  const rider = await User.findById(userId).select("isMobileVerified +firstRideCouponBooking").session(session).lean();
  if (!rider?.isMobileVerified) throw new CouponUnavailable("Verify your number to use a first-ride offer.");

  const previous = rider.firstRideCouponBooking;
  if (previous) {
    // Fail closed for a missing claim, and only free a prior claim after a terminal void.
    const voided = await Booking.exists({ _id: previous, user: userId, status: { $in: VOID_STATUSES } }).session(session);
    if (!voided) throw new CouponUnavailable("A first-ride offer is already reserved on your account.");
  }

  const locked = await User.updateOne(
    { _id: userId, isMobileVerified: true, firstRideCouponBooking: previous ?? null },
    { $set: { firstRideCouponBooking: bookingId } },
    { session, timestamps: false },
  );
  if (locked.matchedCount !== 1 || !(await isFirstRideOfferEligible(userId, session))) {
    throw new CouponUnavailable("A first-ride offer is no longer available for this account.");
  }

  const terms = await Coupon.findOne({ _id: coupon.code, ...couponWindow() }).session(session).lean();
  if (!terms) throw new CouponUnavailable("This offer ended before the ride could be requested.");
  const check = getAppliedCoupon(terms, {
    ...breakdown, totalFare: coupon.originalTotal, discount: breakdown.discount - coupon.discountAmount,
    couponDiscount: undefined,
  }, vendorSplitRequired(process.env.VENDOR_FARE_V1_ENABLED, breakdown));
  if (check.discountAmount !== coupon.discountAmount || check.title !== coupon.title) {
    throw new CouponUnavailable("This offer changed. Apply it again to review the latest fare.");
  }
}
