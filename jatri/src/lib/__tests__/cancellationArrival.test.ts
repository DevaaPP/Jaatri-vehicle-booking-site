import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { calculateDynamicCancellationFee } from "@/lib/cancellationEngine";
import { GET, POST } from "@/app/api/booking/[id]/cancel/route";
import { NextRequest } from "next/server";

const fixture = vi.hoisted(() => ({
  booking: vi.fn(), receiptLookup: vi.fn(), user: vi.fn(), driver: vi.fn(), wallet: vi.fn(),
  transition: vi.fn(), settlement: vi.fn(), update: vi.fn(),
}));
vi.mock("@/auth", () => ({ auth: async () => ({ user: { email: "rider@example.test" } }) }));
vi.mock("@/lib/db", () => ({ default: async () => undefined }));
vi.mock("@/models/booking.model", () => ({ default: { findById: fixture.booking, findOne: fixture.receiptLookup, updateOne: fixture.update } }));
vi.mock("@/models/user.model", () => ({ default: { findOne: fixture.user, findById: fixture.driver } }));
vi.mock("@/models/wallet.model", () => ({ default: { findOne: fixture.wallet } }));
vi.mock("@/models/wallet-transaction.model", () => ({ default: {} }));
vi.mock("@/lib/bookingStateMachine", () => ({ transitionBookingState: fixture.transition }));
vi.mock("@/lib/webPush", () => ({ sendPushToUser: vi.fn() }));
vi.mock("@/lib/socketServerEmit", () => ({ emitSocketEvent: vi.fn() }));
vi.mock("@/lib/cancellationEngine", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/cancellationEngine")>()),
  processRideCancellationSettlement: fixture.settlement,
}));

const now = new Date("2026-12-24T12:00:00Z").getTime();
const acceptedAt = new Date(now - 180_000);
const booking = {
  _id: "test-booking", user: "rider", driver: "driver",
  status: "confirmed", acceptedAt, fare: 150, vehicleType: "car",
  pickupOtp: "1234", pickupLocation: { coordinates: [92, 26] },
  paymentStatus: "cash",
};
const near: [number, number] = [92, 26];
const far: [number, number] = [92.05, 26];
const assess = (patch: Partial<Parameters<typeof calculateDynamicCancellationFee>[0]> = {}) =>
  calculateDynamicCancellationFee({ booking, cancelledBy: "user", ...patch });
const fromDb = (data: unknown) => ({ select: () => ({ lean: async () => data }) });

beforeEach(() => {
  vi.setSystemTime(now);
  vi.clearAllMocks();
  fixture.booking.mockResolvedValue(booking);
  fixture.user.mockReturnValue(fromDb({ _id: "rider", role: "user" }));
  fixture.driver.mockReturnValue(fromDb(null));
  fixture.update.mockResolvedValue({ matchedCount: 1 });
  fixture.receiptLookup.mockReturnValue(fromDb(null));
  fixture.wallet.mockReturnValue({ lean: async () => ({ balance: 10, outstandingAmount: 0 }) });
  fixture.transition.mockResolvedValue({ success: true, booking: { ...booking, status: "cancelled" } });
  fixture.settlement.mockResolvedValue({
    refundAmount: 0, walletDeducted: 10, outstandingAccrued: 18, driverCompCredited: 20, isPlatformAdvance: false,
  });
});
afterEach(() => vi.useRealTimers());

describe("cancellation arrival evidence", () => {
  it("does not interpret an already-issued pickup code as arrival", () => {
    expect(assess()).toMatchObject({ fee: 28, driverArrived: false, policyCategory: "DRIVER_EN_ROUTE" });
    expect(assess({ booking: { ...booking, pickupOtp: "" } })).toEqual(assess());
  });
  it.each([undefined, new Date(now - 60_001), new Date(now + 1), "invalid"])(
    "ignores a missing, stale, future or invalid GPS timestamp (%s)", (timestamp) => {
      expect(assess({ driverLocation: near, driverLocationUpdatedAt: timestamp })).toMatchObject({ fee: 28, driverArrived: false });
    }
  );
  it("ignores a position reported before this assignment", () => {
    expect(assess({
      booking: { ...booking, acceptedAt: new Date(now - 50_000) },
      driverLocation: near, driverLocationUpdatedAt: new Date(now - 55_000),
    })).toMatchObject({ fee: 0, driverArrived: false, policyCategory: "GRACE_PERIOD" });
  });
  it("retains the arrived tier for a recent near-pickup position", () => {
    expect(assess({ driverLocation: near, driverLocationUpdatedAt: new Date(now - 10_000) }))
      .toMatchObject({ fee: 60, driverArrived: true, policyCategory: "DRIVER_ARRIVED" });
  });
  it.each([["bike", 40], ["scooty", 40], ["auto", 50], ["e-rickshaw", 50], ["mini", 60], ["priority", 60], ["loading", 80], ["truck", 100]])(
    "uses the saved quote fleet category (%s), not a default car when vehicle is an ID", (vehicleType, fee) => {
      expect(assess({
        booking: { ...booking, vehicle: "vehicle-id", fareBreakdown: { vehicleType } },
        driverLocation: near, driverLocationUpdatedAt: new Date(now - 10_000),
      })).toMatchObject({ fee, driverArrived: true });
    }
  );
  it("preserves the distance waiver for a recent far-away position", () => {
    expect(assess({ driverLocation: far, driverLocationUpdatedAt: new Date(now - 10_000) }))
      .toMatchObject({ fee: 0, driverArrived: false, policyCategory: "DRIVER_DELAY_WAIVED" });
  });
  it("ignores invalid coordinates", () => {
    expect(assess({ driverLocation: [200, 26], driverLocationUpdatedAt: new Date(now) }))
      .toMatchObject({ fee: 28, driverArrived: false });
  });
  it("preserves free cancellation before assignment and through 120 seconds", () => {
    expect(assess({ booking: { ...booking, driver: null, status: "requested" } })).toMatchObject({ fee: 0, policyCategory: "NO_DRIVER" });
    expect(assess({ booking: { ...booking, acceptedAt: new Date(now - 120_000) } })).toMatchObject({ fee: 0, policyCategory: "GRACE_PERIOD" });
  });
  it("preserves driver-fault and non-rider waivers", () => {
    expect(assess({ reason: "Driver asked to cancel" })).toMatchObject({ fee: 0, policyCategory: "DRIVER_DELAY_WAIVED" });
    expect(assess({ cancelledBy: "driver" })).toMatchObject({ fee: 0, policyCategory: "DRIVER_CANCELLED" });
  });
  it("preview and settlement both use the corrected fee, with canonical rider wallet", async () => {
    const ctx = { params: Promise.resolve({ id: "test-booking" }) };
    // This client-supplied actor cannot suppress the displayed fee.
    const preview = await GET(new NextRequest("http://localhost/api/booking/test-booking/cancel?cancelledBy=driver"), ctx);
    expect(await preview.json()).toMatchObject({ fee: 28, willDeductFromWallet: 10, willAddToOutstanding: 18 });
    expect(fixture.wallet).toHaveBeenCalledWith({ userId: "rider" });
    const response = await POST(new NextRequest("http://localhost/api/booking/test-booking/cancel", { method: "POST", body: JSON.stringify({ cancelledBy: "driver" }) }), ctx);
    expect(await response.json()).toMatchObject({ cancellationFee: 28, walletDeducted: 10, outstandingAccrued: 18, settlementConfirmed: true });
    expect(fixture.settlement).toHaveBeenCalledWith(expect.objectContaining({ cancellationFee: 28 }));
    expect(fixture.update).toHaveBeenCalledWith(expect.anything(), { $set: expect.objectContaining({
      cancellationReceipt: expect.objectContaining({ cancellationFee: 28, walletDeducted: 10, outstandingAccrued: 18 }),
    }) });
  });
  it("returns the stored receipt to the rider and never recalculates a cancelled ride", async () => {
    const ctx = { params: Promise.resolve({ id: "test-booking" }) };
    const record = { cancellationFee: 28, walletDeducted: 10, refundAmount: 0, outstandingAccrued: 18, confirmedAt: new Date(now) };
    fixture.booking.mockResolvedValue({ ...booking, status: "cancelled" });
    fixture.receiptLookup.mockReturnValue(fromDb({ cancellationReceipt: record }));
    const req = new NextRequest("http://localhost/api/booking/test-booking/cancel?receipt=1");
    const response = await GET(req, ctx);
    expect(await response.json()).toMatchObject({ receipt: { ...record, confirmedAt: record.confirmedAt.toISOString() } });
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    expect(fixture.receiptLookup).toHaveBeenCalledWith({ _id: "test-booking", user: "rider", status: "cancelled" });
    expect(fixture.driver).not.toHaveBeenCalled();
    fixture.user.mockReturnValue(fromDb({ _id: "driver", role: "driver" }));
    expect((await GET(req, ctx)).status).toBe(403);
    expect(fixture.receiptLookup).toHaveBeenCalledTimes(1);
  });
  it("does not report a verified receipt when settlement throws, or when no receipt was stored", async () => {
    const ctx = { params: Promise.resolve({ id: "test-booking" }) };
    fixture.settlement.mockRejectedValueOnce(new Error("synthetic settlement interruption"));
    const response = await POST(new NextRequest("http://localhost/api/booking/test-booking/cancel", { method: "POST" }), ctx);
    expect(await response.json()).toMatchObject({ settlementConfirmed: false, receipt: null });
    expect(fixture.update).not.toHaveBeenCalled();
    fixture.booking.mockResolvedValue({ ...booking, status: "cancelled" });
    const read = await GET(new NextRequest("http://localhost/api/booking/test-booking/cancel?receipt=1"), ctx);
    expect(await read.json()).toMatchObject({ receipt: null });
  });
});
