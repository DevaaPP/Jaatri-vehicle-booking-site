import { describe, expect, it } from "vitest";
import { calculateFareBreakdown } from "@/lib/fareEngine";
import { calculateCommissionSplit } from "@/lib/commission";
import { freezeVendorFare } from "@/lib/vendorFareSettlement";
import { applyCouponToBreakdown, couponCode, couponVendorSplit, getAppliedCoupon, legacyCouponSplit, CouponUnavailable } from "@/lib/coupons/pricing";

const fixed = { code: "HELLO", title: "Welcome", discountType: "fixed" as const, discountValue: 100 };
const percentage = { ...fixed, discountType: "percentage" as const, discountValue: 20, maximumDiscount: 7 };
const base = calculateFareBreakdown("auto", 6);

describe("platform-funded first-ride coupon pricing", () => {
  it("normalizes codes without accepting non-ASCII lookalikes or overlong inputs", () => {
    expect(couponCode(" hello-1 ")).toBe("HELLO-1");
    expect(couponCode(null)).toBe("");
    for (const input of ["HÉLLO", "ＷELCOME", "x!", ["WELCOME"], "a".repeat(33)]) expect(() => couponCode(input)).toThrow(CouponUnavailable);
  });

  it("keeps vendor net, transport tax, and commission intact in v1", () => {
    const promo = getAppliedCoupon(fixed, base, true);
    const discounted = applyCouponToBreakdown(base, promo);
    const original = freezeVendorFare(base.totalFare, base);
    const paid = couponVendorSplit(promo, discounted);
    expect(promo.discountAmount).toBe(Math.floor(base.platformFee));
    expect(discounted.totalFare).toBe(base.totalFare - promo.discountAmount);
    expect(discounted.taxes).toBe(base.taxes);
    expect(discounted.couponDiscount).toBe(promo.discountAmount);
    expect(paid).toEqual({
      ...original,
      grossPaise: original.grossPaise - promo.discountAmount * 100,
      riderBookingFeePaise: original.riderBookingFeePaise - promo.discountAmount * 100,
    });
  });

  it("debits legacy platform revenue, not the driver's earnings or original taxes", () => {
    const promo = getAppliedCoupon(fixed, base, false);
    const standard = calculateCommissionSplit(base.totalFare);
    const paid = legacyCouponSplit(promo);
    expect(paid.partnerAmount).toBe(standard.partnerAmount);
    expect(paid.adminCommission).toBeGreaterThanOrEqual(base.taxes);
    expect(paid.adminCommission + paid.partnerAmount).toBe(base.totalFare - promo.discountAmount);
  });

  it("enforces percentage caps and rejects missing caps, stacking, and arrears", () => {
    expect(getAppliedCoupon(percentage, base, true).discountAmount).toBe(Math.min(7, Math.floor(base.platformFee)));
    expect(() => getAppliedCoupon({ ...percentage, maximumDiscount: null }, base, true)).toThrow(CouponUnavailable);
    expect(() => getAppliedCoupon(fixed, { ...base, discount: 2 }, true)).toThrow(/can’t be combined/);
    expect(() => getAppliedCoupon(fixed, { ...base, cancellationDues: 2 }, true)).toThrow(/unpaid dues/);
  });

  it("does not grant a credit on a fare with no platform budget", () => {
    expect(() => getAppliedCoupon(fixed, { ...base, platformFee: 0 }, true)).toThrow(CouponUnavailable);
    expect(() => getAppliedCoupon(fixed, { ...base, totalFare: 10, platformFee: 9, taxes: 2 }, false)).toThrow(CouponUnavailable);
  });
});
