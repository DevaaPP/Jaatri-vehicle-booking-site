import { describe, it, expect } from "vitest";
import {
  calculateFareBreakdown,
  calculateWaitingFee,
  DEFAULT_VEHICLE_RATES,
} from "@/lib/fareEngine";

describe("Fare Engine Pricing Architecture and Calculations", () => {
  describe("Distance-Only Fare Baseline", () => {
    it("calculates accurate baseline fare for a 10 km car ride", () => {
      const breakdown = calculateFareBreakdown("car", 10);
      const carRates = DEFAULT_VEHICLE_RATES.car;

      expect(breakdown.distanceKm).toBe(10);
      expect(breakdown.baseFare).toBe(carRates.baseFare);
      expect(breakdown.pricePerKm).toBe(carRates.pricePerKm);
      expect(breakdown.baseIncludedKm).toBe(3);
      expect(breakdown.billableDistanceKm).toBe(7);
      expect(breakdown.distanceFare).toBe(126);
      expect(breakdown.timeFare).toBe(26.4);
      expect(breakdown.platformFee).toBe(11.62);
      expect(breakdown.rideGst).toBe(11.62);
      expect(breakdown.platformGst).toBe(2.09);
      expect(breakdown.taxes).toBe(13.71);
      expect(breakdown.totalFare).toBe(258);
      expect(breakdown.roundingAdjustment).toBe(0.27);
    });

    it("prices estimated travel time, and uses the route duration when provided", () => {
      const breakdown = calculateFareBreakdown("bike", 5);
      expect(breakdown.pricePerMinute).toBe(0.5);
      expect(breakdown.timeFare).toBe(6);
      expect(breakdown.timeMinutes).toBe(12);
      const route = calculateFareBreakdown("bike", 5, undefined, undefined, 0, false, undefined, undefined, 0, 20);
      expect(route.timeFare).toBe(10);
      expect(route.timeMinutes).toBe(20);
    });

    it("enforces minimum base fare on very short 0 km or 0.1 km trips", () => {
      const breakdown = calculateFareBreakdown("auto", 0.1);
      const autoRates = DEFAULT_VEHICLE_RATES.auto;

      expect(breakdown.baseFare).toBe(autoRates.baseFare);
      expect(breakdown.totalFare).toBeGreaterThanOrEqual(autoRates.baseFare);
    });
  });

  it("charges only extra distance for Toto, including the exact fee and separate GST", () => {
    const b = calculateFareBreakdown("toto", 5);
    expect(b).toMatchObject({ vehicleType: "e-rickshaw", baseFare: 30, baseIncludedKm: 1.5, billableDistanceKm: 3.5,
      distanceFare: 35, timeFare: 7.2, platformFee: 3.61, rideGst: 3.61, platformGst: 0.65, taxes: 4.26, totalFare: 80, roundingAdjustment: -0.07 });
  });
  describe("Waiting Charges Calculation", () => {
    it("charges zero when driver waiting time is within the free window (3 mins)", () => {
      const arrivedAt = new Date("2026-10-21T10:00:00Z");
      const startedAt = new Date("2026-10-21T10:02:30Z"); // 2.5 minutes

      const waitResult = calculateWaitingFee(arrivedAt, startedAt, 2.5, 3);
      expect(waitResult.waitingMinutes).toBe(2);
      expect(waitResult.billableMinutes).toBe(0);
      expect(waitResult.waitingCharge).toBe(0);
    });

    it("charges accurate per-minute waiting fee beyond free window", () => {
      const arrivedAt = new Date("2026-10-21T10:00:00Z");
      const startedAt = new Date("2026-10-21T10:08:00Z"); // 8 minutes (5 billable mins)

      const waitResult = calculateWaitingFee(arrivedAt, startedAt, 2.5, 3);
      expect(waitResult.waitingMinutes).toBe(8);
      expect(waitResult.billableMinutes).toBe(5);
      expect(waitResult.waitingCharge).toBe(Math.round(5 * 2.5));
    });
  });

  describe("Surge Multipliers", () => {
    it("correctly scales fare when a surge multiplier is active", () => {
      const normalBreakdown = calculateFareBreakdown("mini", 10, undefined, 1.0);
      const surgeBreakdown = calculateFareBreakdown("mini", 10, undefined, 1.5);

      expect(surgeBreakdown.surgeMultiplier).toBe(1.5);
      expect(surgeBreakdown.surgeAmount).toBeGreaterThan(0);
      expect(surgeBreakdown.totalFare).toBeGreaterThan(normalBreakdown.totalFare);
    });
  });

  describe("Student Pass Discount Invariants", () => {
    it("applies 10% student discount up to ₹50 cap when eligible", () => {
      // 15 km car ride: vehicleType, distanceKm, customRates, overrideSurge, discountAmount, isStudent
      const breakdown = calculateFareBreakdown("car", 15, undefined, 1.0, 0, true);

      expect(breakdown.isStudentDiscountApplied).toBe(true);
      expect(breakdown.studentDiscount).toBeGreaterThan(0);
      expect(breakdown.studentDiscount).toBeLessThanOrEqual(50); // Capped at ₹50
    });

    it("does not apply student discount if trip subtotal is below minimum student fare threshold", () => {
      // A very cheap short trip
      const breakdown = calculateFareBreakdown("bike", 0.5, undefined, 1.0, 0, true);

      if (breakdown.totalFare < 100) {
        expect(breakdown.isStudentDiscountApplied).toBe(false);
        expect(breakdown.studentDiscount).toBe(0);
      }
    });
  });

  describe("Fleet Vehicle Types Consistency", () => {
    const fleets = Object.keys(DEFAULT_VEHICLE_RATES);

    fleets.forEach((fleet) => {
      it(`calculates a positive and valid total fare for ${fleet}`, () => {
        const breakdown = calculateFareBreakdown(fleet, 8);
        expect(breakdown.totalFare).toBeGreaterThan(0);
        expect(breakdown.baseFare).toBeGreaterThan(0);
        expect(breakdown.pricePerKm).toBeGreaterThan(0);
        expect(breakdown.taxes).toBeGreaterThanOrEqual(0);
        const included = DEFAULT_VEHICLE_RATES[fleet].baseIncludedKm;
        expect(calculateFareBreakdown(fleet, included - 0.1).distanceFare).toBe(0);
        expect(calculateFareBreakdown(fleet, included).distanceFare).toBe(0);
        expect(calculateFareBreakdown(fleet, included + 1).distanceFare).toBe(DEFAULT_VEHICLE_RATES[fleet].pricePerKm);
        expect(breakdown.platformFeeRate).toBe(0.05);
        expect(breakdown.taxRate).toBe(0.05);
        expect(breakdown.platformGstRate).toBe(0.18);
        expect(Math.round((breakdown.rideGst! + breakdown.platformGst!) * 100)).toBe(Math.round(breakdown.taxes * 100));
      });
    });
  });
});

describe("selected capacity-based tariff", () => {
  const selected = [
    ["scooty", 20, 1, 7, .50, 24, 60],
    ["bike", 25, 1, 8, .50, 29, 70],
    ["e-rickshaw", 30, 1.5, 10, .60, 35, 80],
    ["auto", 40, 1, 13, .85, 47, 113],
    ["mini", 60, 3, 15, .90, 70, 112],
    ["car", 80, 3, 18, 1.10, 92, 143],
    ["priority", 120, 3, 23, 1.40, 138, 203],
    ["loading", 110, 3, 20, 1.25, 126, 183],
    ["truck", 160, 5, 26, 1.50, 182, 197],
  ] as const;
  it.each(selected)("%s matches the approved short/long trip tariff", (fleet, baseFare, baseIncludedKm, pricePerKm, durationRatePerMinute, short, medium) => {
    expect(DEFAULT_VEHICLE_RATES[fleet]).toMatchObject({ baseFare, baseIncludedKm, pricePerKm, durationRatePerMinute });
    expect(calculateFareBreakdown(fleet, 1, undefined, undefined, 0, false, undefined, undefined, 0, 3).totalFare).toBe(short);
    expect(calculateFareBreakdown(fleet, 5, undefined, undefined, 0, false, undefined, undefined, 0, 12).totalFare).toBe(medium);
  });
  it("keeps Intercity's 25 km minimum and the existing long-distance rate", () => {
    expect(DEFAULT_VEHICLE_RATES.intercity).toMatchObject({ baseFare: 250, baseIncludedKm: 10, pricePerKm: 14, durationRatePerMinute: 0.5, minDistance: 25 });
  });
});
