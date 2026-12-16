import { createHmac } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createPaymentOrder, handleRazorpayWebhook, verifyPayment } from "@/lib/paymentService";

const fixtures = vi.hoisted(() => ({
  findBooking: vi.fn(), findCoupon: vi.fn(), updateBooking: vi.fn(),
  findPayment: vi.fn(), paymentExists: vi.fn(), createPayment: vi.fn(),
  fetchCapture: vi.fn(), fetchOrderPayments: vi.fn(), createOrder: vi.fn(),
  transaction: vi.fn(), emit: vi.fn(),
}));

vi.mock("@/lib/db", () => ({ default: vi.fn(async () => ({ transaction: fixtures.transaction })) }));
vi.mock("@/models/booking.model", () => ({ default: {
  findById: fixtures.findBooking, findOne: fixtures.findCoupon, updateOne: fixtures.updateBooking,
} }));
vi.mock("@/models/payment.model", () => ({ default: {
  findOne: fixtures.findPayment, exists: fixtures.paymentExists, create: fixtures.createPayment,
} }));
vi.mock("@/lib/razorpay", () => ({ default: {
  payments: { fetch: fixtures.fetchCapture },
  orders: { create: fixtures.createOrder, fetchPayments: fixtures.fetchOrderPayments },
} }));
vi.mock("@/lib/bookingStateMachine", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/bookingStateMachine")>(),
  transitionBookingState: vi.fn(),
}));
vi.mock("@/lib/cancellationEngine", () => ({ recoverCustomerOutstandingDues: vi.fn() }));
vi.mock("@/lib/postVendorFareSettlement", () => ({ reconcileVendorFareRiderDues: vi.fn() }));
vi.mock("@/lib/socketServerEmit", () => ({ emitSocketEvent: fixtures.emit }));
vi.mock("@/lib/logger", () => ({ default: { warn: vi.fn(), info: vi.fn(), error: vi.fn() } }));

const secret = "fixture-only";
const orderId = "fixture-order";
const paymentId = "fixture-payment";
const capture = { id: paymentId, order_id: orderId, status: "captured", amount: 8500, currency: "INR" };
const args = {
  bookingId: "ride-a", userId: "rider-a", orderId, paymentId,
  signature: createHmac("sha256", secret).update(`${orderId}|${paymentId}`).digest("hex"),
};
const makeBooking = () => ({
  _id: "ride-a", user: "rider-a", fare: 85, status: "awaiting_payment", paymentStatus: "pending",
  coupon: { code: "WELCOME", title: "First ride", originalTotal: 100, discountAmount: 15 },
  adminCommission: 0, partnerAmount: 85, fareBreakdown: { platformFee: 15 },
  save: vi.fn().mockResolvedValue(undefined),
});
const makePayment = () => ({
  _id: "ride-a", booking: "ride-a", user: "rider-a", orderId,
  rideFare: 85, currency: "INR", status: "initiated", transactionId: "",
  save: vi.fn().mockResolvedValue(undefined),
});
let booking: ReturnType<typeof makeBooking>;
let payment: ReturnType<typeof makePayment>;
function webhook(entity?: typeof capture) {
  const body = JSON.stringify({ event: entity ? "payment.captured" : "order.paid", payload: {
    order: { entity: { id: orderId } },
    ...(entity ? { payment: { entity } } : {}),
  } });
  return handleRazorpayWebhook(body, createHmac("sha256", secret).update(body).digest("hex"));
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("RAZORPAY_KEY_SECRET", secret);
  vi.stubEnv("RAZORPAY_WEBHOOK_SECRET", secret);
  booking = makeBooking();
  payment = makePayment();
  fixtures.findBooking.mockReturnValue(Object.assign(Promise.resolve(booking), {
    session: vi.fn().mockResolvedValue(booking),
  }));
  fixtures.findPayment.mockReturnValue(Object.assign(Promise.resolve(payment), {
    session: vi.fn().mockResolvedValue(payment),
  }));
  fixtures.updateBooking.mockResolvedValue({ matchedCount: 1 });
  fixtures.findCoupon.mockReturnValue({ select: vi.fn().mockResolvedValue(booking) });
  fixtures.paymentExists.mockResolvedValue({ _id: payment._id });
  fixtures.transaction.mockImplementation((fn) => fn("mongo-session"));
  fixtures.fetchCapture.mockResolvedValue(capture);
  fixtures.fetchOrderPayments.mockResolvedValue({ items: [capture] });
});
afterEach(() => vi.unstubAllEnvs());

describe("coupon payment reconciliation", () => {
  it("orders the net fare, retaining a zero platform amount and the original driver earnings", async () => {
    fixtures.findPayment.mockResolvedValueOnce(null);
    fixtures.createOrder.mockResolvedValue({ id: orderId, amount: 8500, currency: "INR" });
    fixtures.updateBooking.mockResolvedValue({ matchedCount: 1 });
    await expect(createPaymentOrder(args)).resolves.toMatchObject({ orderId, amount: 8500 });
    expect(fixtures.createPayment).toHaveBeenCalledWith(expect.objectContaining({
      _id: booking._id, rideFare: 85, platformRevenue: 0, driverEarnings: 85, idempotencyKey: "coupon_order_ride-a",
    }));
  });

  it("returns the database winner, not the losing provider order, after a uniqueness collision", async () => {
    fixtures.findPayment.mockResolvedValueOnce(null);
    fixtures.createOrder.mockResolvedValue({ id: "never-exposed-order", amount: 8500, currency: "INR" });
    fixtures.createPayment.mockRejectedValue({ code: 11000 });
    await expect(createPaymentOrder(args)).resolves.toMatchObject({ orderId, amount: 8500 });
    expect(fixtures.findPayment).toHaveBeenLastCalledWith(expect.objectContaining({ _id: booking._id }));
  });

  it("does not expose a previous order after a concurrent state change", async () => {
    fixtures.updateBooking.mockResolvedValue({ matchedCount: 0 });
    await expect(createPaymentOrder(args)).rejects.toThrow("trip changed");
    expect(fixtures.createOrder).not.toHaveBeenCalled();
  });

  it.each([
    ["authorization only", { ...capture, status: "authorized" }],
    ["wrong amount", { ...capture, amount: 10000 }],
    ["wrong currency", { ...capture, currency: "USD" }],
    ["wrong order", { ...capture, order_id: "different-order" }],
  ])("rejects %s before writing either record", async (_description, badCapture) => {
    fixtures.fetchCapture.mockResolvedValue(badCapture);
    await expect(verifyPayment(args)).rejects.toThrow("not been captured");
    expect(fixtures.transaction).not.toHaveBeenCalled();
    expect(booking.save).not.toHaveBeenCalled();
    expect(payment.save).not.toHaveBeenCalled();
  });

  it("rejects an order not bound to the caller's booking without fetching its payment", async () => {
    fixtures.paymentExists.mockResolvedValue(null);
    await expect(verifyPayment(args)).rejects.toThrow("order not found");
    expect(fixtures.fetchCapture).not.toHaveBeenCalled();
  });

  it("confirms once across callback and webhook without altering frozen payouts", async () => {
    await expect(verifyPayment(args)).resolves.toMatchObject({ success: true, isDuplicate: false });
    expect(booking).toMatchObject({ status: "confirmed", paymentStatus: "paid", onlineAmountPaid: 85,
      adminCommission: 0, partnerAmount: 85 });
    expect(booking.save).toHaveBeenCalledWith({ session: "mongo-session" });
    expect(payment.save).toHaveBeenCalledWith({ session: "mongo-session" });
    await expect(webhook(capture)).resolves.toMatchObject({ success: true });
    expect(booking.save).toHaveBeenCalledTimes(1);
    expect(payment.save).toHaveBeenCalledTimes(1);
    expect(fixtures.emit).not.toHaveBeenCalled();
  });

  it("gets the captured payment for a signed order.paid event without a payment entity", async () => {
    await expect(webhook()).resolves.toMatchObject({ success: true });
    expect(fixtures.fetchOrderPayments).toHaveBeenCalledWith(orderId);
    expect(payment).toMatchObject({ status: "success", transactionId: paymentId });
    expect(fixtures.emit).toHaveBeenCalledOnce();
  });

  it("rejects an underpayment from a signed webhook", async () => {
    await expect(webhook({ ...capture, amount: 8400 })).rejects.toThrow("No exact captured payment");
    expect(booking.save).not.toHaveBeenCalled();
    expect(payment.save).not.toHaveBeenCalled();
  });

  it.each(["cancelled", "expired", "completed"])("does not revive a terminal %s booking", async (status) => {
    booking.status = status;
    await expect(webhook(capture)).rejects.toThrow("needs reconciliation");
    expect(booking).toMatchObject({ status, paymentStatus: "pending" });
    expect(booking.save).not.toHaveBeenCalled();
    expect(payment.save).not.toHaveBeenCalled();
    expect(fixtures.emit).not.toHaveBeenCalled();
  });
});
