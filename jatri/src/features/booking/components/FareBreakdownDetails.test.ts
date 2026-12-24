import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { calculateFareBreakdown } from "@/lib/fareEngine";
import { applyCouponToBreakdown } from "@/lib/coupons/pricing";
import FareBreakdownDetails, { fareBreakdownRows } from "./FareBreakdownDetails";

describe("transparent fare details", () => {
  it("reconciles the engine's line items for all fleet classes", () => {
    for (const vehicle of ["scooty", "bike", "auto", "e-rickshaw", "mini", "car", "priority", "intercity", "loading", "truck"]) {
      const b = calculateFareBreakdown(vehicle, 5, undefined, 1.2, 10, false, undefined, undefined, 25, 17);
      expect(fareBreakdownRows(b).reduce((sum, row) => sum + Math.round(row.amount * 100), 0)).toBe(Math.round(b.totalFare * 100));
    }
  });
  it("displays separate GST, base distance and coupon without double-counting", () => {
    const b = calculateFareBreakdown("auto", 5);
    const discounted = applyCouponToBreakdown(b, { code: "TEST", title: "Test", discountAmount: 3, originalTotal: b.totalFare });
    const html = renderToStaticMarkup(createElement(FareBreakdownDetails, { breakdown: discounted, total: discounted.totalFare, couponAmount: 3 }));
    expect(html).toContain("Base fare (first 1 km)");
    expect(html).toContain("Transport GST (5%)");
    expect(html).toContain("GST on platform fee (18%)");
    expect(html).toContain("Platform fee (5%)");
    expect(html).toContain("Coupon discount");
    expect(html).not.toContain("Other recorded discount");
    expect(html).not.toContain("Some itemized details");
  });
  it("does not invent missing percentages or a breakdown", () => {
    const html = renderToStaticMarkup(createElement(FareBreakdownDetails, { breakdown: { baseFare: 20, taxes: 4 }, total: 50 }));
    expect(html).toContain("GST (recorded total)");
    expect(html).not.toContain("5%");
    expect(html).toContain("Some itemized details are unavailable");
    expect(renderToStaticMarkup(createElement(FareBreakdownDetails, { total: 50 }))).toContain("Itemized fare unavailable");
  });
});
