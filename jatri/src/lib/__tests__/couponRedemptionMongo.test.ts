import { afterAll, beforeAll, expect, test, vi } from "vitest";
import mongoose, { Types } from "mongoose";
import connectDb from "@/lib/db";
import { calculateFareBreakdown } from "@/lib/fareEngine";
import Booking from "@/models/booking.model";
import Coupon from "@/models/coupon.model";
import User from "@/models/user.model";
import { applyCouponToBreakdown, getAppliedCoupon } from "@/lib/coupons/pricing";
import { claimFirstRideCoupon, isFirstRideOfferEligible } from "@/lib/coupons/redemption.server";

const uri = process.env.COUPON_FIXTURE_MONGO;
if (uri && !/^mongodb:\/\/127\.0\.0\.1:\d+\/coupon_fixture\?replicaSet=jafare$/.test(uri)) {
  throw new Error("Coupon tests require an isolated, disposable local replica set.");
}
const it = uri ? test : test.skip;
const terms = { code: "WELCOME", title: "Welcome fare", discountType: "fixed" as const, discountValue: 6, maximumDiscount: null };
const base = calculateFareBreakdown("auto", 6);
const applied = getAppliedCoupon(terms, base, false);
const discounted = applyCouponToBreakdown(base, applied);

beforeAll(async () => {
  if (!uri) return;
  vi.stubEnv("MONGODB_URI", uri);
  vi.stubEnv("VENDOR_FARE_V1_ENABLED", "false");
  mongoose.set("autoIndex", false);
  expect(await connectDb()).toBeTruthy();
  await Promise.all([User.init(), Booking.init(), Coupon.init()]);
  await Coupon.create({ _id: terms.code, ...terms, startsAt: new Date(Date.now() - 60_000), endsAt: new Date(Date.now() + 3_600_000), status: "published" });
}, 25_000);

afterAll(async () => {
  if (uri) await mongoose.disconnect();
  vi.unstubAllEnvs();
});

async function rider() {
  const _id = new Types.ObjectId();
  await User.collection.insertOne({ _id, role: "user", name: "Fixture rider", email: `${_id}@example.invalid`, isMobileVerified: true });
  return _id;
}

async function createWithCoupon(user: Types.ObjectId, fail = false, candidate = applied) {
  const db = (await connectDb())!;
  const _id = new Types.ObjectId();
  await db.transaction(async session => {
    await claimFirstRideCoupon(String(user), _id, candidate, discounted, session);
    await Booking.create([{
      _id, user, status: "requested", pickupAddress: "Fixture pickup", dropAddress: "Fixture drop", userMobileNumber: "9000000000",
      pickupLocation: { coordinates: [91.75, 26.15] }, dropLocation: { coordinates: [91.77, 26.17] },
      fare: discounted.totalFare, fareBreakdown: discounted, coupon: candidate,
    }], { session });
    if (fail) throw new Error("simulated booking failure");
  });
  return _id;
}

it("allows exactly one concurrent coupon booking per account", async () => {
  const user = await rider();
  const results = await Promise.allSettled([createWithCoupon(user), createWithCoupon(user)]);
  expect(results.filter(result => result.status === "fulfilled")).toHaveLength(1);
  expect(await Booking.countDocuments({ user })).toBe(1);
  expect(await Booking.findOne({ user }).lean()).toMatchObject({ fare: discounted.totalFare, coupon: applied });
});

it("rolls back the coupon and booking on transaction failure", async () => {
  const user = await rider();
  await expect(createWithCoupon(user, true)).rejects.toThrow("simulated booking failure");
  expect(await Booking.countDocuments({ user })).toBe(0);
  expect((await User.findById(user).select("+firstRideCouponBooking").lean())?.firstRideCouponBooking).toBeUndefined();
  await expect(createWithCoupon(user)).resolves.toBeDefined();
});

it("releases a voided reservation but never grants a returning rider another coupon", async () => {
  const user = await rider();
  const first = await createWithCoupon(user);
  await Booking.updateOne({ _id: first }, { $set: { status: "cancelled" } });
  const second = await createWithCoupon(user);
  await Booking.updateOne({ _id: second }, { $set: { status: "completed" } });
  expect(await isFirstRideOfferEligible(String(user))).toBe(false);
  await expect(createWithCoupon(user)).rejects.toMatchObject({ code: "COUPON_UNAVAILABLE" });
});

it("does not book with an offer that was paused between the quote and write", async () => {
  const user = await rider();
  await Coupon.updateOne({ _id: terms.code }, { $set: { status: "paused" } });
  try {
    await expect(createWithCoupon(user)).rejects.toMatchObject({ code: "COUPON_UNAVAILABLE" });
    expect(await Booking.countDocuments({ user })).toBe(0);
  } finally {
    await Coupon.updateOne({ _id: terms.code }, { $set: { status: "published" } });
  }
});
