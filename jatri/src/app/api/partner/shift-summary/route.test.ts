import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const fixture = vi.hoisted(() => ({
  driver: { role: "vendor", name: "Fixture Driver", isOnline: true, rating: 5, totalRatingsCount: 0, dailyCancellationCount: 2, lastCancellationDate: new Date("2026-12-24T02:00:00Z"), cancellationCount: 2 } as any,
  session: { user: { id: "fixture-driver" } } as any,
  completed: [{ partnerAmount: 21.52, fare: 30 }, { partnerAmount: 0, fare: 100 }] as any[],
  recent: [{ _id: "trip", pickupAddress: "Pickup", dropAddress: "Drop", fare: 30, partnerAmount: 21.52, status: "completed", completedAt: new Date("2026-12-24T07:00:00Z"), updatedAt: new Date("2026-12-25T07:00:00Z") }] as any[],
  query: [] as any[],
}));
vi.mock("@/auth", () => ({ auth: async () => fixture.session }));
vi.mock("@/lib/db", () => ({ default: async () => undefined }));
vi.mock("@/models/user.model", () => ({ default: { findById: () => ({ select: () => ({ lean: async () => fixture.driver }) }) } }));
vi.mock("@/models/booking.model", () => ({ default: {
  find: (query: any) => {
    fixture.query.push(query);
    return query.status === "completed" ? { lean: async () => fixture.completed } : { sort: () => ({ limit: () => ({ select: () => ({ lean: async () => fixture.recent }) }) }) };
  },
  countDocuments: async () => 2,
} }));
import { GET } from "./route";
beforeEach(() => {
  fixture.query = [];
  fixture.session = { user: { id: "fixture-driver" } };
  fixture.driver = { role: "vendor", name: "Fixture Driver", isOnline: true, rating: 5, totalRatingsCount: 0, dailyCancellationCount: 2, lastCancellationDate: new Date("2026-12-24T02:00:00Z"), cancellationCount: 2 };
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-24T07:30:00Z"));
});
afterEach(() => vi.useRealTimers());

describe("driver shift summary route", () => {
  it("uses driver-owned completed timestamps at IST boundaries; never fakes metrics", async () => {
    const response = await GET();
    expect(response.status).toBe(200);
    const data = await response.json();
    expect(fixture.query[0]).toEqual({
      driver: "fixture-driver", status: "completed", $or: [
        { completedAt: { $gte: new Date("2026-12-23T18:30:00Z"), $lt: new Date("2026-12-24T18:30:00Z") } },
        { completedAt: null, actualDropoffTime: { $gte: new Date("2026-12-23T18:30:00Z"), $lt: new Date("2026-12-24T18:30:00Z") } },
      ],
    });
    expect(data.shift.todayEarnings).toBe(21.52);
    expect(data.shift.todayTrips).toBe(2);
    expect(data.shift.dailyCancellations).toBe(2);
    expect(data.shift.hoursOnline).toBeNull();
    expect(data.shift.acceptanceRate).toBeNull();
    expect(data.shift.rating).toBeNull();
    expect(data.recentTrips[0].actualDropoffTime).toBe("2026-12-24T07:00:00.000Z");
    expect(data.recentTrips[0].tripDurationMinutes).toBeNull();
  });
  it("returns a rating only when the driver has ratings", async () => {
    fixture.driver.rating = 4.6;
    fixture.driver.totalRatingsCount = 5;
    expect((await (await GET()).json()).shift.rating).toBe(4.6);
  });
  it("rejects non-driver roles before reading bookings", async () => {
    fixture.driver.role = "user";
    expect((await GET()).status).toBe(403);
    expect(fixture.query).toEqual([]);
    fixture.session = null;
    expect((await GET()).status).toBe(401);
  });
});
