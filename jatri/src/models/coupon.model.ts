import mongoose, { Schema, type Model } from "mongoose";
import {
  COUPON_CODE_PATTERN,
  COUPON_DISCOUNT_TYPES,
  COUPON_STATUSES,
  isCouponAmount,
  type CouponStatus,
  type CouponTerms,
} from "@/lib/coupons/adminCouponRules";

export interface ICoupon extends CouponTerms {
  _id: string;
  code: string;
  status: CouponStatus;
  version: number;
  createdAt: Date;
  updatedAt: Date;
}

const CouponSchema = new Schema<ICoupon>({
  // MongoDB's built-in unique index on _id guarantees code uniqueness even with autoIndex disabled.
  _id: { type: String, required: true, match: COUPON_CODE_PATTERN },
  code: {
    type: String,
    required: true,
    immutable: true,
    match: COUPON_CODE_PATTERN,
    unique: true,
    validate: function (this: ICoupon, value: string) { return value === this._id; },
  },
  title: { type: String, trim: true, required: true, maxlength: 80 },
  description: { type: String, trim: true, default: "", maxlength: 240 },
  discountType: { type: String, required: true, enum: COUPON_DISCOUNT_TYPES },
  discountValue: { type: Number, required: true, validate: (value: number) => isCouponAmount(value) },
  maximumDiscount: { type: Number, default: null, validate: (value: number | null) => value === null || isCouponAmount(value) },
  startsAt: { type: Date, required: true },
  endsAt: { type: Date, required: true },
  status: { type: String, required: true, default: "draft", enum: COUPON_STATUSES },
  version: { type: Number, required: true, default: 0, min: 0 },
}, { timestamps: true, versionKey: false });

CouponSchema.pre("validate", function () {
  if (this.startsAt && this.endsAt && this.endsAt <= this.startsAt) {
    this.invalidate("endsAt", "The end date must be after the start date.");
  }
  if (this.discountType === "percentage") {
    if (!isCouponAmount(this.discountValue, 100)) this.invalidate("discountValue", "Invalid percentage.");
    if (!isCouponAmount(this.maximumDiscount)) this.invalidate("maximumDiscount", "Percentage discounts require a cap.");
  } else if (this.discountType === "fixed" && this.maximumDiscount != null) {
    this.invalidate("maximumDiscount", "A fixed discount cannot have a cap.");
  }
});

const Coupon: Model<ICoupon> = mongoose.models.Coupon || mongoose.model<ICoupon>("Coupon", CouponSchema);
export default Coupon;
