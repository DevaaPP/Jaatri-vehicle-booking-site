import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const fixture = vi.hoisted(() => ({
  session: { user: { id: "driver" } } as any,
  user: { role: "vendor" } as any,
  query: null as any,
  rows: [{ fare: 100, partnerAmount: 0, completedAt: new Date("2026-12-24T02:00:00Z") }, { fare: 70, partnerAmount: 61.25, completedAt: new Date("2026-12-23T18:30:00Z") }],
}));
vi.mock("@/auth", () => ({ auth: async () => fixture.session }));
vi.mock("@/lib/db", () => ({ default: async () => undefined }));
vi.mock("@/models/user.model", () => ({ default: { findById: () => ({ select: () => ({ lean: async () => fixture.user }) }) } }));
vi.mock("@/models/booking.model", () => ({ default: { find: (query: unknown) => { fixture.query = query; return { select: () => ({ lean: async () => fixture.rows }) }; } } }));
import { GET } from "./route";
beforeEach(() => {
  fixture.session = { user: { id: "driver" } };
  fixture.user = { role: "vendor" };
  fixture.query = null;
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-24T07:30:00Z"));
});
afterEach(() => vi.useRealTimers());
describe("driver earnings route", () => {
  it("bounds the completed trip query to seven Indian calendar days and the signed-in driver", async () => {
    const res = await GET();
    expect(res.status).toBe(200);
    expect(fixture.query).toEqual({ driver: "driver", status: "completed", $or: [
      { completedAt: { $gte: new Date("2026-12-17T18:30:00Z"), $lt: new Date("2026-12-24T18:30:00Z") } },
      { completedAt: null, actualDropoffTime: { $gte: new Date("2026-12-17T18:30:00Z"), $lt: new Date("2026-12-24T18:30:00Z") } },
    ] });
    const data = await res.json();
    expect(data.earnings.map((x: any) => x.earnings)).toEqual([0, 0, 0, 0, 0, 0, 61.25]);
  });
  it("returns proper errors instead of fake empty earnings for unauthenticated/non-driver", async () => {
    fixture.session = null;
    expect((await GET()).status).toBe(401);
    fixture.session = { user: { id: "driver" } };
    fixture.user = { role: "user" };
    expect((await GET()).status).toBe(403);
    expect(fixture.query).toBeNull();
  });
});
