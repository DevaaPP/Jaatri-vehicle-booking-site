/**
 * RideNow Payment Service Architecture (Phase 7)
 * Strictly separates:
 * 1. Ride Fare (Gross customer payment)
 * 2. Platform Revenue (Platform booking fee + Commission)
 * 3. Driver Earnings (Net driver credit)
 * 4. Refunds (Partial & Full)
 * 5. Idempotent webhook verification & transaction reconciliation
 */
import crypto from "crypto";
import connectDb from "@/lib/db";
import razorpay from "@/lib/razorpay";
import Booking from "@/models/booking.model";
import Payment, { IPayment } from "@/models/payment.model";
import { applyCapturedCouponTransition, canConfirmCouponPayment, transitionBookingState } from "@/lib/bookingStateMachine";
import { calculateCommissionSplit } from "@/lib/commission";
import { vendorRupees } from "@/lib/vendorFareSettlement";
import { reconcileVendorFareRiderDues } from "@/lib/postVendorFareSettlement";
import { generateSecureOtp } from "@/lib/cryptoOtp";
import { recoverCustomerOutstandingDues } from "@/lib/cancellationEngine";
import { Types, type Connection } from "mongoose";
import type { IBooking } from "@/models/booking.model";
import logger from "@/lib/logger";

export interface CreateOrderParams {
  bookingId: string;
  userId: string;
  idempotencyKey?: string;
}

export interface VerifyPaymentParams {
  bookingId: string;
  orderId: string;
  paymentId: string;
  signature: string;
  userId?: string;
}

export interface WebhookEventPayload {
  event: string;
  payload: {
    payment?: {
      entity: {
        id: string;
        order_id: string;
        amount: number;
        currency: string;
        status: string;
        method: string;
        notes?: Record<string, any>;
      };
    };
    order?: {
      entity: {
        id: string;
        amount: number;
        receipt: string;
        status: string;
        notes?: Record<string, any>;
      };
    };
  };
}

/**
 * Creates or retrieves an existing payment order with idempotency.
 */
export async function createPaymentOrder(params: CreateOrderParams) {
  await connectDb();
  const { bookingId, userId, idempotencyKey } = params;

  const booking = await Booking.findById(bookingId);
  if (!booking) {
    throw new Error("Booking not found");
  }

  if (booking.user.toString() !== userId.toString()) {
    throw new Error("Unauthorized to initiate payment for this booking");
  }

  if (["completed", "cancelled", "expired"].includes(booking.status)) {
    throw new Error(`Cannot pay for a booking in '${booking.status}' state`);
  }

  if (booking.paymentStatus === "paid") {
    throw new Error("Booking has already been paid for");
  }

  const amountPaise = Math.round(booking.fare * 100);
  if (booking.coupon && (
    !canConfirmCouponPayment(booking.status) ||
    booking.paymentStatus !== "pending" ||
    !Number.isSafeInteger(amountPaise) || amountPaise <= 0
  )) throw new Error("This discounted trip is not available for online payment.");
  const effectiveIdempotencyKey = booking.coupon
    ? `coupon_order_${booking._id}`
    : idempotencyKey || `order_${booking._id}_${booking.fare}`;

  const effectiveKeyId = (
    process.env.RAZORPAY_KEY_ID ||
    process.env.NEXT_PUBLIC_RAZORPAY_KEY ||
    process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID ||
    ""
  ).trim();

  const ensureCouponOrderMayBeExposed = async () => {
    if (!booking.coupon) return;
    const pending = await Booking.updateOne({
      _id: booking._id, status: { $in: ["awaiting_payment", "confirmed"] }, paymentStatus: "pending",
    }, { $set: { paymentStatus: "pending" } }, { timestamps: false });
    if (pending.matchedCount !== 1) throw new Error("The trip changed before payment could start.");
  };

  // Check existing initiated/pending payment record
  const existingPayment = await Payment.findOne({
    booking: booking._id,
    idempotencyKey: effectiveIdempotencyKey,
    status: { $in: ["initiated", "pending"] },
  });

  if (existingPayment && existingPayment.orderId) {
    if (booking.coupon && (String(existingPayment._id) !== String(booking._id) ||
      existingPayment.currency !== "INR" || Math.round(existingPayment.rideFare * 100) !== amountPaise)) {
      throw new Error("Stored payment order does not match the discounted trip.");
    }
    await ensureCouponOrderMayBeExposed();
    return {
      orderId: existingPayment.orderId,
      amount: booking.coupon ? amountPaise : booking.fare * 100,
      currency: "INR",
      paymentId: existingPayment._id,
      keyId: effectiveKeyId,
    };
  }

  // Calculate revenue separation (Platform Revenue vs Driver Earnings)
  const platformFee = booking.fareBreakdown?.platformFee || 15;
  const dues = booking.cancellationDuesIncluded || 0;
  const rideFareOnly = Math.max(0, booking.fare - dues);
  const { adminCommission, partnerAmount } = calculateCommissionSplit(rideFareOnly);
  const vendor = booking.vendorFareSplit;
  const platformRevenue = vendor
    ? vendorRupees(vendor.commissionPaise + vendor.riderBookingFeePaise)
    : booking.coupon ? booking.adminCommission : adminCommission + platformFee + dues;
  const driverEarnings = vendor
    ? vendorRupees(vendor.netPaise)
    : booking.coupon ? booking.partnerAmount : partnerAmount;
  if (booking.coupon && (
    typeof platformRevenue !== "number" || typeof driverEarnings !== "number" ||
    !Number.isFinite(platformRevenue) || !Number.isFinite(driverEarnings) ||
    platformRevenue < 0 || driverEarnings < 0 ||
    Math.round((platformRevenue + driverEarnings) * 100) +
      (vendor ? vendor.riderTaxPaise + vendor.riderDuesPaise : 0) !== amountPaise
  )) throw new Error("Invalid stored discounted trip split.");

  // Generate order via Razorpay
  const order = await razorpay.orders.create({
    amount: amountPaise,
    currency: "INR",
    receipt: `rcpt_${booking._id.toString().slice(-8)}`,
    notes: {
      bookingId: booking._id.toString(),
      userId: userId.toString(),
    },
  });

  if (booking.coupon && (!order.id || order.currency !== "INR" || Number(order.amount) !== amountPaise)) {
    throw new Error("The provider order does not match the discounted trip.");
  }

  try {
    await Payment.create({
      // MongoDB's intrinsic unique _id guarantees a single returned coupon
      // order per booking, even if optional secondary indexes are unavailable.
      ...(booking.coupon ? { _id: booking._id } : {}),
      booking: booking._id,
      user: booking.user,
      driver: booking.driver,
      orderId: order.id,
      method: "online",
      status: "initiated",
      rideFare: booking.fare,
      platformRevenue,
      driverEarnings,
      ...(vendor ? {
        riderTax: vendorRupees(vendor.riderTaxPaise),
        riderDues: vendorRupees(vendor.riderDuesPaise),
        vendorCommission: vendorRupees(vendor.commissionPaise),
        riderBookingFee: vendorRupees(vendor.riderBookingFeePaise),
        vendorFareVersion: vendor.version,
      } : {}),
      currency: "INR",
      idempotencyKey: effectiveIdempotencyKey,
    });
  } catch (error) {
    // A concurrent caller may already have created the one order exposed to riders.
    if (!booking.coupon || (error as { code?: number }).code !== 11000) throw error;
    const winner = await Payment.findOne({
      _id: booking._id, booking: booking._id, idempotencyKey: effectiveIdempotencyKey,
      status: { $in: ["initiated", "pending"] },
    });
    if (!winner?.orderId || winner.currency !== "INR" || Math.round(winner.rideFare * 100) !== amountPaise) throw error;
    await ensureCouponOrderMayBeExposed();
    return { orderId: winner.orderId, amount: amountPaise, currency: "INR", keyId: effectiveKeyId };
  }

  if (booking.coupon) {
    await ensureCouponOrderMayBeExposed();
  } else {
    booking.paymentStatus = "pending";
    await booking.save();
  }

  return {
    orderId: order.id,
    amount: order.amount,
    currency: order.currency,
    keyId: effectiveKeyId,
  };
}

type CapturedCouponPayment = {
  id: string; order_id: string | null; amount: number | string; currency: string; status: string;
};

function matchesCouponCapture(capture: CapturedCouponPayment, orderId: string, expectedPaise: number) {
  const amount = Number(capture.amount);
  return capture.status === "captured" && Boolean(capture.id) && capture.order_id === orderId &&
    capture.currency === "INR" && Number.isSafeInteger(amount) && amount === expectedPaise && expectedPaise > 0;
}

/** Commit the receipt and booking together, without reviving a terminal ride. */
async function confirmCapturedCouponPayment(
  connection: Connection, bookingId: Types.ObjectId, capture: CapturedCouponPayment, viaWebhook = false,
): Promise<{ booking: IBooking; payment: IPayment; isDuplicate: boolean }> {
  const result = await connection.transaction(async (session) => {
    const booking = await Booking.findById(bookingId).session(session);
    const payment = await Payment.findOne({ booking: bookingId, orderId: capture.order_id }).session(session);
    if (!booking?.coupon || !payment || String(payment._id) !== String(booking._id) ||
      String(payment.user) !== String(booking.user) ||
      payment.currency !== "INR" || Math.round(payment.rideFare * 100) !== Math.round(booking.fare * 100) ||
      !matchesCouponCapture(capture, payment.orderId, Math.round(booking.fare * 100))) {
      throw new Error("Captured payment does not match this discounted trip.");
    }

    if (payment.transactionId === capture.id &&
      ["success", "refunded", "partially_refunded"].includes(payment.status) &&
      ["paid", "refunded"].includes(booking.paymentStatus)) {
      return { booking, payment, isDuplicate: true };
    }

    if (!["initiated", "pending", "success"].includes(payment.status) ||
      (payment.transactionId && payment.transactionId !== capture.id) ||
      !canConfirmCouponPayment(booking.status) ||
      booking.paymentStatus !== "pending") {
      logger.error("payment.coupon.capture_needs_reconciliation", {
        bookingId: String(bookingId), orderId: capture.order_id, paymentId: capture.id, status: booking.status,
      });
      throw new Error("The trip cannot be confirmed. This captured payment needs reconciliation.");
    }

    const now = new Date();
    applyCapturedCouponTransition(booking);
    booking.paymentDeadline = undefined;
    booking.onlineAmountPaid = booking.fare;
    if (!booking.pickupOtp) {
      booking.pickupOtp = generateSecureOtp(4);
      booking.pickupOtpExpires = new Date(now.getTime() + 60 * 60 * 1000);
    }
    // The split was frozen at booking, including legitimate zero values.
    await booking.save({ session });
    payment.status = "success";
    payment.transactionId = capture.id;
    payment.reconciledAt = now;
    if (viaWebhook) payment.webhookProcessed = true;
    payment.gatewayResponse = { paymentId: capture.id, orderId: capture.order_id, verifiedAt: now };
    await payment.save({ session });
    return { booking, payment, isDuplicate: false };
  });

  // Modern dues recovery is idempotent and can be retried. Legacy dues use
  // a separate ledger, so only the winning confirmation runs it.
  if (result.booking.paymentStatus === "paid" && result.booking.cancellationDuesIncluded &&
    (result.booking.vendorFareSplit || !result.isDuplicate)) {
    try {
      if (result.booking.vendorFareSplit) {
        await reconcileVendorFareRiderDues(bookingId);
      } else {
        await recoverCustomerOutstandingDues({
          userId: result.booking.user, paidAmount: result.booking.cancellationDuesIncluded, bookingId,
        });
      }
    } catch (error) {
      logger.error("payment.coupon.dues_recovery_failed", { bookingId: String(bookingId), error: String(error) });
    }
  }
  return result;
}

async function emitCouponPaymentConfirmed(booking: IBooking) {
  const { emitSocketEvent } = await import("@/lib/socketServerEmit");
  const bookingId = String(booking._id);
  const data = { bookingId, status: booking.status, paymentStatus: booking.paymentStatus };
  await Promise.all([
    ...(booking.driver ? [emitSocketEvent({
      userId: booking.driver.toString(), event: "booking-updated", data, directBookingId: bookingId,
    })] : []),
    emitSocketEvent({
      userId: booking.user.toString(), event: "booking-updated",
      data: { ...data, pickupOtp: booking.pickupOtp },
    }),
  ]);
}

/**
 * Authoritatively verifies gateway signature and settles transaction.
 */
export async function verifyPayment(params: VerifyPaymentParams) {
  const connection = await connectDb();
  const { bookingId, orderId, paymentId, signature } = params;

  // 1. Verify HMAC Signature
  const secret = process.env.RAZORPAY_KEY_SECRET;
  if (!secret) {
    throw new Error("Payment gateway configuration missing key secret");
  }

  const expectedSignature = crypto
    .createHmac("sha256", secret)
    .update(`${orderId}|${paymentId}`)
    .digest("hex");

  const sigBuf = Buffer.from(expectedSignature, "utf8");
  const recBuf = Buffer.from(signature, "utf8");
  if (sigBuf.length !== recBuf.length || !crypto.timingSafeEqual(sigBuf, recBuf)) {
    throw new Error("Invalid payment signature verification failed");
  }

  // 2. Fetch Booking & Payment record
  const booking = await Booking.findById(bookingId);
  if (!booking) {
    throw new Error("Booking not found");
  }

  // ── Ownership: caller must own this booking ────────────────────────────
  if (params.userId && booking.user?.toString() !== params.userId.toString()) {
    throw new Error("Unauthorized to verify payment for this booking");
  }

  if (booking.coupon) {
    if (!connection || !await Payment.exists({ booking: booking._id, orderId, user: booking.user })) {
      throw new Error("Payment order not found for this booking");
    }
    const capture = await razorpay.payments.fetch(paymentId);
    if (capture.id !== paymentId || !matchesCouponCapture(capture, orderId, Math.round(booking.fare * 100))) {
      throw new Error("This payment has not been captured for the discounted trip total. Check your trip before paying again.");
    }
    return { success: true, ...await confirmCapturedCouponPayment(connection, booking._id, capture) };
  }

  // Idempotency: If already confirmed and paid with this transaction, return success
  if (booking.paymentStatus === "paid") {
    const existingSuccess = await Payment.findOne({
      booking: booking._id,
      transactionId: paymentId,
      status: "success",
    });
    if (existingSuccess) {
      return { success: true, booking, payment: existingSuccess, isDuplicate: true };
    }
  }

  // 3. Update Payment record to SUCCESS
  const payment = await Payment.findOneAndUpdate(
    booking.vendorFareSplit ? { orderId, booking: booking._id } : { orderId },
    {
      $set: {
        transactionId: paymentId,
        status: "success",
        reconciledAt: new Date(),
        gatewayResponse: { paymentId, orderId, verifiedAt: new Date() },
      },
    },
    { returnDocument: "after", upsert: !booking.vendorFareSplit }
  );
  if (!payment) throw new Error("Payment order not found for this booking");

  // 4. Update Booking and generate pickup OTP if not set
  booking.paymentStatus = "paid";
  if (!booking.pickupOtp) {
    booking.pickupOtp = generateSecureOtp(4);
    booking.pickupOtpExpires = new Date(Date.now() + 60 * 60 * 1000);
  }

  booking.adminCommission = payment.vendorCommission ?? payment.platformRevenue;
  booking.partnerAmount = payment.driverEarnings;

  // Transition booking to confirmed via State Machine
  await transitionBookingState({
    bookingId: booking._id,
    targetStatus: "confirmed",
    actorRole: "system",
    payload: {
      paymentStatus: "paid",
      pickupOtp: booking.pickupOtp,
      pickupOtpExpires: booking.pickupOtpExpires,
      adminCommission: booking.adminCommission,
      partnerAmount: payment.driverEarnings,
    },
  });

  // 5. Recover customer outstanding cancellation dues if included in this ride
  if (booking.user && booking.cancellationDuesIncluded && booking.cancellationDuesIncluded > 0) {
    try {
      if (booking.vendorFareSplit) {
        await reconcileVendorFareRiderDues(booking._id);
      } else {
        await recoverCustomerOutstandingDues({
          userId: booking.user,
          paidAmount: booking.cancellationDuesIncluded,
          bookingId: booking._id,
        });
      }
    } catch (recErr: any) {
      logger.error("payment.verify.dues_recovery_failed", {
        bookingId: String(booking._id),
        userId: String(booking.user),
        amount: booking.cancellationDuesIncluded,
        error: recErr?.message || String(recErr),
      });
    }
  }

  return {
    success: true,
    booking,
    payment,
    isDuplicate: false,
  };
}

/**
 * Handles Webhook event with signature validation and replay protection.
 */
export async function handleRazorpayWebhook(
  rawBody: string,
  webhookSignature: string
): Promise<{ success: boolean; event: string; message: string }> {
  const connection = await connectDb();

  const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET;
  if (!webhookSecret) {
    // Fail closed: if the secret is not configured we cannot authenticate the
    // webhook caller, so we must not process the event.
    throw new Error("RAZORPAY_WEBHOOK_SECRET is not configured; webhook rejected");
  }

  const expectedSignature = crypto
    .createHmac("sha256", webhookSecret)
    .update(rawBody)
    .digest("hex");

  const sigBuf = Buffer.from(expectedSignature, "utf8");
  const recBuf = Buffer.from(webhookSignature, "utf8");
  if (sigBuf.length !== recBuf.length || !crypto.timingSafeEqual(sigBuf, recBuf)) {
    throw new Error("Invalid webhook signature");
  }

  const data: WebhookEventPayload = JSON.parse(rawBody);
  const event = data.event;

  if (event === "order.paid" || event === "payment.captured") {
    const paymentEntity = data.payload.payment?.entity;
    const orderEntity = data.payload.order?.entity;
    const orderId = paymentEntity?.order_id || orderEntity?.id;
    const paymentId = paymentEntity?.id;

    if (orderId) {
      const notesType = orderEntity?.notes?.type || paymentEntity?.notes?.type;
      const topupUserId = orderEntity?.notes?.userId || paymentEntity?.notes?.userId;

      // 1. Reconcile Customer Wallet Top-Up
      if (notesType === "wallet_topup" && topupUserId) {
        const amountPaise = Number(paymentEntity?.amount || orderEntity?.amount || 0);
        const creditRupees = Math.round(amountPaise / 100);

        if (creditRupees > 0) {
          const { creditUserWalletTopup } = await import("@/lib/walletLedger");
          const topupResult = await creditUserWalletTopup({
            userId: topupUserId,
            amount: creditRupees,
            razorpayOrderId: orderId,
            razorpayPaymentId: paymentId,
            source: "Online Payment (Webhook Reconciled)",
          });

          // Emit real-time update to user wallet
          try {
            const { emitSocketEvent } = await import("@/lib/socketServerEmit");
            await emitSocketEvent({
              userId: topupUserId,
              event: "wallet-updated",
              data: {
                balance: topupResult.balanceAfter,
                amountCredited: creditRupees,
              },
            });
          } catch (socketErr) {
            logger.warn("payment.webhook.wallet_socket_emit_failed", { error: String(socketErr) });
          }

          logger.info("payment.webhook.wallet_topup_reconciled", {
            userId: topupUserId,
            orderId,
            paymentId,
            amount: creditRupees,
            isIdempotentReplay: topupResult.isIdempotentReplay,
          });

          return {
            success: true,
            event,
            message: `Wallet topup of ₹${creditRupees} successfully reconciled via webhook`,
          };
        }
      }

      // 2. Reconcile Driver Platform Dues Settlement
      const duesDriverId = orderEntity?.notes?.driverId || paymentEntity?.notes?.driverId;
      if (notesType === "driver_platform_dues_settlement" && duesDriverId) {
        const amountPaise = Number(paymentEntity?.amount || orderEntity?.amount || 0);
        const duesRupees = Math.round(amountPaise / 100);

        if (duesRupees > 0) {
          const { settleDriverPlatformDues } = await import("@/lib/walletLedger");
          const duesResult = await settleDriverPlatformDues({
            driverId: duesDriverId,
            amount: duesRupees,
            razorpayOrderId: orderId,
            razorpayPaymentId: paymentId,
          });

          logger.info("payment.webhook.driver_dues_reconciled", {
            driverId: duesDriverId,
            orderId,
            paymentId,
            paidAmount: duesResult.paidAmount,
          });

          return {
            success: true,
            event,
            message: `Driver platform dues settlement of ₹${duesResult.paidAmount} reconciled via webhook`,
          };
        }
      }

      // 3. Reconcile Ride Booking Payment
      const paymentDoc = await Payment.findOne({ orderId });
      const couponBooking = paymentDoc
        ? await Booking.findOne({ _id: paymentDoc.booking, "coupon.code": { $exists: true } }).select("fare")
        : null;
      if (paymentDoc && couponBooking) {
        if (!connection) throw new Error("Payment database unavailable.");
        const expectedPaise = Math.round(couponBooking.fare * 100);
        // Some signed order.paid events omit the payment entity.
        const matching = paymentEntity
          ? [paymentEntity].filter((p) => matchesCouponCapture(p, orderId, expectedPaise))
          : (await razorpay.orders.fetchPayments(orderId)).items
            .filter((p) => matchesCouponCapture(p, orderId, expectedPaise));
        if (matching.length !== 1) throw new Error("No exact captured payment for the discounted trip.");
        const result = await confirmCapturedCouponPayment(connection, paymentDoc.booking, matching[0], true);
        if (!result.isDuplicate) {
          try {
            await emitCouponPaymentConfirmed(result.booking);
          } catch (error) {
            logger.warn("payment.coupon.socket_emit_failed", { error: String(error) });
          }
        }
        return { success: true, event, message: "Discounted trip payment reconciled." };
      }
      if (paymentDoc && paymentDoc.status !== "success") {
        paymentDoc.status = "success";
        paymentDoc.transactionId = paymentId || paymentDoc.transactionId;
        paymentDoc.webhookProcessed = true;
        paymentDoc.reconciledAt = new Date();
        await paymentDoc.save();

        const booking = await Booking.findById(paymentDoc.booking);
        if (booking && booking.paymentStatus !== "paid") {
          booking.paymentStatus = "paid";
          if (!booking.pickupOtp) {
            booking.pickupOtp = generateSecureOtp(4);
            booking.pickupOtpExpires = new Date(Date.now() + 60 * 60 * 1000);
          }
          booking.adminCommission = paymentDoc.vendorCommission ?? paymentDoc.platformRevenue;
          booking.partnerAmount = paymentDoc.driverEarnings;
          await booking.save();

          // Full state reconciliation via booking state machine
          await transitionBookingState({
            bookingId: booking._id,
            targetStatus: "confirmed",
            actorRole: "system",
            payload: {
              paymentStatus: "paid",
              pickupOtp: booking.pickupOtp,
              pickupOtpExpires: booking.pickupOtpExpires,
              adminCommission: booking.adminCommission,
              partnerAmount: paymentDoc.driverEarnings,
            },
          });

          // Recover customer outstanding cancellation dues if included in this ride
          if (booking.user && booking.cancellationDuesIncluded && booking.cancellationDuesIncluded > 0) {
            try {
              if (booking.vendorFareSplit) {
                await reconcileVendorFareRiderDues(booking._id);
              } else {
                await recoverCustomerOutstandingDues({
                  userId: booking.user,
                  paidAmount: booking.cancellationDuesIncluded,
                  bookingId: booking._id,
                });
              }
            } catch (recErr: any) {
              logger.error("payment.webhook.dues_recovery_failed", {
                bookingId: String(booking._id),
                userId: String(booking.user),
                amount: booking.cancellationDuesIncluded,
                error: recErr?.message || String(recErr),
              });
            }
          }

          // Emit real-time updates to rider and driver
          try {
            const { emitSocketEvent } = await import("@/lib/socketServerEmit");
            if (booking.driver) {
              await emitSocketEvent({
                userId: booking.driver.toString(),
                event: "booking-updated",
                data: {
                  bookingId: booking._id.toString(),
                  status: "confirmed",
                  paymentStatus: "paid",
                },
                directBookingId: booking._id.toString(),
              });
            }
            if (booking.user) {
              await emitSocketEvent({
                userId: booking.user.toString(),
                event: "booking-updated",
                data: {
                  bookingId: booking._id.toString(),
                  status: "confirmed",
                  paymentStatus: "paid",
                  pickupOtp: booking.pickupOtp,
                },
                directBookingId: booking._id.toString(),
              });
            }
          } catch (sockErr: any) {
            logger.warn("payment.webhook.socket_emit_failed", {
              bookingId: String(booking._id),
              error: sockErr?.message || String(sockErr),
            });
          }

          // Web push to user
          if (booking.user) {
            try {
              const { sendPushToUser } = await import("@/lib/webPush");
              await sendPushToUser(booking.user.toString(), {
                title: "Payment Confirmed! 🚗",
                body: "Your ride is confirmed. Open Jaatri to track your driver in real-time.",
                url: `/ride/${booking._id}`,
              });
            } catch (pushErr: any) {
              logger.warn("payment.webhook.push_notification_failed", {
                bookingId: String(booking._id),
                userId: String(booking.user),
                error: pushErr?.message || String(pushErr),
              });
            }
          }
        }
      }
    }
  }

  return { success: true, event, message: "Webhook processed successfully" };
}
