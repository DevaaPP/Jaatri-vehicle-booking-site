import { beforeEach, describe, expect, it, vi } from "vitest";
import { Types } from "mongoose";
import { GET } from "./route";
import { parseRiderRatingSummary } from "@/lib/riderRating";
const ID = "507f1f77bcf86cd799439011";
const f = vi.hoisted(() => ({ auth: vi.fn(), exists: vi.fn(), aggregate: vi.fn() }));
vi.mock("@/auth", () => ({ auth: f.auth }));
vi.mock("@/lib/db", () => ({ default: async () => undefined }));
vi.mock("@/models/user.model", () => ({ default: { exists: f.exists } }));
vi.mock("@/models/booking.model", () => ({ default: { aggregate: f.aggregate } }));

beforeEach(() => {
  vi.resetAllMocks();
  f.auth.mockResolvedValue({ user: { id: ID, role: "user" } });
  f.exists.mockResolvedValue({ _id: ID });
});
describe("account passenger rating", () => {
  it("averages real received ratings only, and isolates the authenticated rider", async () => {
    f.aggregate.mockResolvedValue([{ average: 4.333333333, count: 3 }]);
    const response = await GET();
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    expect(await response.json()).toEqual({ success: true, rating: { average: 4.3, count: 3 } });
    expect(f.exists).toHaveBeenCalledWith({ _id: new Types.ObjectId(ID), role: "user" });
    expect(f.aggregate).toHaveBeenCalledWith([
      { $match: { user: new Types.ObjectId(ID), status: "completed", driver: { $ne: null }, customerRating: { $type: "number", $gte: 1, $lte: 5 } } },
      { $group: { _id: null, average: { $avg: "$customerRating" }, count: { $sum: 1 } } },
    ]);
  });
  it("does not turn a new rider into a perfect-rating account", async () => {
    f.aggregate.mockResolvedValue([]);
    expect(await (await GET()).json()).toEqual({ success: true, rating: { average: null, count: 0 } });
  });
  it("returns unauthorized without querying data", async () => {
    f.auth.mockResolvedValue(null);
    expect((await GET()).status).toBe(401);
    expect(f.exists).not.toHaveBeenCalled();
    expect(f.aggregate).not.toHaveBeenCalled();
  });
  it("checks persisted role before aggregation even if session claims rider", async () => {
    f.exists.mockResolvedValue(null);
    expect((await GET()).status).toBe(403);
    expect(f.aggregate).not.toHaveBeenCalled();
  });
  it("does not claim no ratings when the database fails", async () => {
    f.aggregate.mockRejectedValue(new Error("unspecified outage"));
    const response = await GET();
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ success: false });
  });
  it("rejects a malformed summary, fake 5, or count without average", () => {
    expect(parseRiderRatingSummary({ average: 5, count: 0 })).toBeNull();
    expect(parseRiderRatingSummary({ average: null, count: 1 })).toBeNull();
    expect(parseRiderRatingSummary({ average: 0, count: 1 })).toBeNull();
    expect(parseRiderRatingSummary({ average: 5, count: 1 })).toEqual({ average: 5, count: 1 });
  });
});
