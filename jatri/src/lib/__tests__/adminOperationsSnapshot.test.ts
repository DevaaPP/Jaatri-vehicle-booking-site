import { beforeEach, describe, expect, it, vi } from "vitest";
import { parseOperationsSnapshot } from "@/features/admin/operationsSnapshot";

const mock = vi.hoisted(() => ({
  auth: vi.fn(), connect: vi.fn(), rides: vi.fn(), vendors: vi.fn(), withdrawals: vi.fn(), safety: vi.fn(),
}));
vi.mock("@/auth", () => ({ auth: mock.auth }));
vi.mock("@/lib/db", () => ({ default: mock.connect }));
vi.mock("@/models/booking.model", () => ({ default: { countDocuments: mock.rides } }));
vi.mock("@/models/user.model", () => ({ default: { countDocuments: mock.vendors } }));
vi.mock("@/models/withdrawal.model", () => ({ default: { countDocuments: mock.withdrawals } }));
vi.mock("@/models/safetyIncident.model", () => ({ default: { countDocuments: mock.safety } }));
import { GET } from "@/app/api/admin/overview/route";

function result(value: number | Error) {
  return { maxTimeMS: vi.fn().mockReturnValue({
    exec: () => typeof value === "number" ? Promise.resolve(value) : Promise.reject(value),
  }) };
}

describe("admin operations snapshot", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mock.auth.mockResolvedValue({ user: { id: "fixture", role: "admin" } });
  });

  it.each([null, { role: "admin" }, { id: "fixture", role: "support" }, { id: "fixture", role: "vendor" }, { id: "fixture", role: "user" }])(
    "blocks unauthorized sessions before database access (%j)",
    async (user) => {
      mock.auth.mockResolvedValue(user && { user });
      const response = await GET();
      expect(response.status).toBe(401);
      expect(mock.connect).not.toHaveBeenCalled();
      expect(mock.rides).not.toHaveBeenCalled();
    },
  );

  it("returns only selected operational counts and separates partial query errors from zero", async () => {
    const dispatching = result(0);
    mock.rides.mockReturnValueOnce(dispatching).mockReturnValueOnce(result(3)).mockReturnValueOnce(result(4));
    mock.vendors.mockReturnValue(result(8));
    mock.withdrawals.mockReturnValue(result(6));
    mock.safety.mockReturnValue(result(new Error("internal details")));
    const response = await GET();
    const payload = await response.json();
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    expect(payload).toEqual({
      capturedAt: expect.any(String),
      counts: {
        dispatchingRides: 0, pickupRides: 3, inProgressRides: 4,
        onlineVendorAccounts: 8, pendingWithdrawals: 6, openSafetyIncidents: null,
      },
    });
    expect(parseOperationsSnapshot(payload)).toEqual(payload);
    expect(mock.rides.mock.calls.flatMap(([filter]) => filter.status.$in as string[])).not.toContain("completed");
    expect(mock.rides.mock.calls.flatMap(([filter]) => filter.status.$in as string[])).not.toContain("scheduled");
    expect(mock.vendors).toHaveBeenCalledWith({ role: "vendor", isOnline: true });
    expect(mock.withdrawals).toHaveBeenCalledWith({ status: "pending" });
    expect(mock.safety).toHaveBeenCalledWith({ status: { $in: ["active", "investigating"] } });
    expect(dispatching.maxTimeMS).toHaveBeenCalledWith(2500);
  });

  it("does not disclose infrastructure details when connection fails", async () => {
    mock.connect.mockRejectedValue(new Error("internal details"));
    const response = await GET();
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ message: "Overview unavailable" });
  });

  it("preserves zero while rejecting unknown, negative, fractional and nonnumeric counters", () => {
    expect(parseOperationsSnapshot({
      capturedAt: "2026-12-23T09:00:00Z",
      counts: { dispatchingRides: 0, pickupRides: -1, inProgressRides: 1.2, onlineVendorAccounts: "0", pendingWithdrawals: Infinity },
    })?.counts).toEqual({
      dispatchingRides: 0, pickupRides: null, inProgressRides: null,
      onlineVendorAccounts: null, pendingWithdrawals: null, openSafetyIncidents: null,
    });
    expect(parseOperationsSnapshot({ capturedAt: "n/a", counts: {} })).toBeNull();
  });
});
