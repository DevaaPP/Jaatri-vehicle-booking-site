import { describe, expect, it } from "vitest";
import { driverDayBounds, sameDriverDay, driverEarningsSeries } from "@/lib/driverDashboardMetrics";
import { driverLocationPatch, isRecentDriverFix } from "@/lib/driverDashboardLocation";

describe("driver operational dashboard time", () => {
  it("sets today at Indian midnight, not host midnight", () => {
    const result = driverDayBounds(new Date("2026-12-24T18:30:00.000Z"));
    expect(result.start.toISOString()).toBe("2026-12-24T18:30:00.000Z");
    expect(result.end.toISOString()).toBe("2026-12-25T18:30:00.000Z");
  });
  it("excludes previous and next India day, including timezone boundaries", () => {
    const now = new Date("2026-12-24T07:00:00Z");
    expect(sameDriverDay("2026-12-23T18:29:59.999Z", now)).toBe(false);
    expect(sameDriverDay("2026-12-23T18:30:00.000Z", now)).toBe(true);
    expect(sameDriverDay("2026-12-24T18:29:59.999Z", now)).toBe(true);
    expect(sameDriverDay("2026-12-24T18:30:00.000Z", now)).toBe(false);
    expect(sameDriverDay(null, now)).toBe(false);
    expect(sameDriverDay("bad-date", now)).toBe(false);
  });
});
describe("driver dashboard location", () => {
  const now = 1_000_000;
  const fix = { timestamp: now - 1000, coords: { latitude: 26.1, longitude: 91.7 } };
  it("never publishes on an offline or transitioning dashboard", () => {
    expect(driverLocationPatch(fix, false, false, now)).toBeNull();
    expect(driverLocationPatch(fix, true, true, now)).toBeNull();
  });
  it("sends only coordinates, never re-enables duty in a delayed location update", () => {
    expect(driverLocationPatch(fix, true, false, now)).toEqual(fix.coords);
    expect(driverLocationPatch(fix, true, false, now)).not.toHaveProperty("isOnline");
  });
  it("rejects stale, future, invalid coordinates and accepts real zero coordinates", () => {
    expect(isRecentDriverFix({ ...fix, timestamp: now - 30_001 }, now)).toBe(false);
    expect(isRecentDriverFix({ ...fix, timestamp: now + 1 }, now)).toBe(false);
    expect(isRecentDriverFix({ ...fix, coords: { latitude: 91, longitude: 0 } }, now)).toBe(false);
    expect(isRecentDriverFix({ ...fix, coords: { latitude: NaN, longitude: 0 } }, now)).toBe(false);
    expect(isRecentDriverFix({ ...fix, coords: { latitude: 0, longitude: 0 } }, now)).toBe(true);
  });
});

describe("driver earnings chart", () => {
  it("shows seven consecutive IST days, includes zero days, ignores old and future trips, and preserves a zero stored payout", () => {
    const now = new Date("2026-12-24T07:00:00Z");
    const series = driverEarningsSeries([
      { completedAt: "2026-12-17T18:29:59Z", partnerAmount: 500, fare: 600 },
      { completedAt: "2026-12-17T18:30:00Z", partnerAmount: 20, fare: 30 },
      { completedAt: "2026-12-23T18:30:00Z", partnerAmount: 0, fare: 100 },
      { actualDropoffTime: "2026-12-24T02:00:00Z", partnerAmount: 22.5, fare: 30 },
      { completedAt: "2026-12-24T18:30:00Z", partnerAmount: 900, fare: 1000 },
      { partnerAmount: 30, fare: 50 },
    ], now);
    expect(series).toHaveLength(7);
    expect(series.map(row => row.earnings)).toEqual([20, 0, 0, 0, 0, 0, 22.5]);
    expect(series[0].date).toContain("18");
    expect(series[6].date).toContain("24");
  });
  it("uses the same legacy commission helper as the shift summary only when a share is missing", () => {
    const now = new Date("2026-12-24T07:00:00Z");
    const row = driverEarningsSeries([{ completedAt: now, fare: 100 }], now).at(-1);
    expect(row?.earnings).toBe(85);
  });
});
