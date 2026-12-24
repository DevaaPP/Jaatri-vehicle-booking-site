import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { calculateFareBreakdown } from "@/lib/fareEngine";
import TripInvoiceModal from "./TripInvoiceModal";
import type { BookingDetailsData } from "./TripDetailsModal";

const booking: BookingDetailsData = {
  _id: "booking-123456",
  createdAt: "2026-11-26T09:30:00.000Z",
  pickupAddress: "Pickup",
  dropAddress: "Drop",
  fare: 112,
  status: "completed",
  paymentStatus: "paid",
  fareBreakdown: { taxes: 8.34, couponDiscount: 25 },
  coupon: { code: "FIRST25", title: "First ride", discountAmount: 25, originalTotal: 137 },
};

function renderReceipt(overrides: Partial<BookingDetailsData> = {}) {
  return renderToStaticMarkup(createElement(TripInvoiceModal, {
    booking: { ...booking, ...overrides },
    isOpen: true,
    onClose() {},
  }));
}

describe("coupon ride receipt", () => {
  it("shows the new frozen tariff breakdown without inventing tax identity", () => {
    const breakdown = calculateFareBreakdown("toto", 5);
    const text = renderReceipt({ coupon: undefined, fare: breakdown.totalFare, fareBreakdown: breakdown });
    for (const value of ["Base fare (first 1.5 km)", "Extra distance (3.5 km", "Estimated travel time (12 min", "Platform fee (5%)", "Transport GST (5%)", "GST on platform fee (18%)", "₹2.20", "₹0.40", "₹49.00"]) expect(text).toContain(value);
    expect(text).not.toContain("GST E-Invoice Generated");
  });
  it("shows the original amount, recorded tax, coupon credit and booked net fare", () => {
    const text = renderReceipt();
    for (const value of ["Fare before coupon", "₹137.00", "Tax included before coupon", "₹8.34", "Coupon credit (FIRST25)", "−₹25.00", "Fare after coupon", "₹112.00"]) {
      expect(text).toContain(value);
    }
    expect(text).not.toContain("GST E-Invoice Generated");
    expect(text).not.toContain("5.0%");
  });

  it("omits tax when not recorded and adds a real tip to the receipt total", () => {
    const text = renderReceipt({ fareBreakdown: undefined, tipAmount: 12 });
    expect(text).not.toContain("Tax included before coupon");
    expect(text).toContain("Driver tip");
    expect(text).toContain("₹124.00");
  });

  it("does not label a cancelled coupon fare as charged", () => {
    const text = renderReceipt({ status: "cancelled" });
    expect(text).toContain("No charge");
    expect(text).not.toContain("₹112.00");
  });

  it("does not invent historical GST for bookings without recorded tax", () => {
    const text = renderReceipt({ coupon: undefined, fareBreakdown: undefined });
    expect(text).toContain("RIDE RECEIPT");
    expect(text).toContain("Recorded booked fare");
    expect(text).not.toContain("GST E-Invoice Generated");
    expect(text).not.toContain("18AABCR1234F1Z5");
    expect(text).not.toContain("Coupon credit");
  });
});
