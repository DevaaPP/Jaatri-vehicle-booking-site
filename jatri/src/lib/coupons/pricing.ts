import { calculateCommissionSplit } from "@/lib/commission";
import { freezeVendorFare, type VendorFareSplit } from "@/lib/vendorFareSettlement";
import type { IFareBreakdown } from "@/lib/fareEngine";
import { normalizeCouponCode } from "./adminCouponRules";

export interface AppliedCoupon {
  code: string;
  title: string;
  discountAmount: number;
  originalTotal: number;
}

type Terms = Pick<AppliedCoupon, "code" | "title"> & {
  discountType: "fixed" | "percentage";
  discountValue: number;
  maximumDiscount?: number | null;
};

export class CouponUnavailable extends Error {
  readonly code = "COUPON_UNAVAILABLE";
  constructor(message = "This coupon is no longer available for your ride.") { super(message); }
}

export function couponCode(value: unknown): string {
  if (value === undefined || value === null || value === "") return "";
  const normalized = normalizeCouponCode(value);
  if (!normalized) {
    throw new CouponUnavailable("Enter a valid coupon code.");
  }
  return normalized;
}

export function getAppliedCoupon(
  terms: Terms,
  breakdown: IFareBreakdown,
  v1: boolean,
): AppliedCoupon {
  const total = breakdown.totalFare;
  const fee = Math.max(0, breakdown.platformFee);
  const taxes = Math.max(0, breakdown.taxes);
  if (!Number.isSafeInteger(total) || total <= 1 || !Number.isFinite(fee) || !Number.isFinite(taxes) ||
      (breakdown.cancellationDues ?? 0) > 0) {
    throw new CouponUnavailable("Coupons can’t be used on rides that include unpaid dues.");
  }
  if (breakdown.discount > 0 || breakdown.isStudentDiscountApplied || breakdown.isReferralDiscountApplied) {
    throw new CouponUnavailable("This fare already has a discount. Coupons can’t be combined with it.");
  }
  const { discountType, discountValue, maximumDiscount } = terms;
  const percentageOK = discountType === "percentage" && discountValue <= 100 &&
    Number.isFinite(maximumDiscount) && maximumDiscount! > 0;
  if (!Number.isFinite(discountValue) || discountValue <= 0 || !(percentageOK || discountType === "fixed")) {
    throw new CouponUnavailable();
  }
  const requested = percentageOK ? Math.min(total * discountValue / 100, maximumDiscount!) : discountValue;
  const platformBudget = v1 ? fee : Math.min(fee, calculateCommissionSplit(total).adminCommission - taxes);
  // A platform credit cannot reduce taxes, dues or the original vendor's earnings.
  const discountAmount = Math.floor(Math.min(requested, platformBudget, total - 1));
  if (!Number.isSafeInteger(discountAmount) || discountAmount <= 0) {
    throw new CouponUnavailable("This ride’s fare does not have enough eligible platform fees for the coupon.");
  }
  return { code: terms.code, title: terms.title, discountAmount, originalTotal: total };
}

export function applyCouponToBreakdown(breakdown: IFareBreakdown, coupon: AppliedCoupon): IFareBreakdown {
  return {
    ...breakdown,
    couponDiscount: coupon.discountAmount,
    discount: breakdown.discount + coupon.discountAmount,
    totalFare: coupon.originalTotal - coupon.discountAmount,
  };
}

export function couponVendorSplit(coupon: AppliedCoupon, breakdown: IFareBreakdown): VendorFareSplit {
  const original = freezeVendorFare(coupon.originalTotal, breakdown);
  const credit = coupon.discountAmount * 100;
  if (credit > original.riderBookingFeePaise) throw new CouponUnavailable();
  return { ...original, grossPaise: original.grossPaise - credit, riderBookingFeePaise: original.riderBookingFeePaise - credit };
}

export function legacyCouponSplit(coupon: AppliedCoupon) {
  const original = calculateCommissionSplit(coupon.originalTotal);
  if (coupon.discountAmount > original.adminCommission) throw new CouponUnavailable();
  return { ...original, adminCommission: original.adminCommission - coupon.discountAmount };
}
