import mongoose, { Schema, Document } from "mongoose";

export interface IFareConfig extends Document {
  vehicleType: string; // e.g. scooty, bike, auto, mini, car, priority, loading, truck
  baseFare: number;
  pricePerKm: number;
  durationRatePerMinute?: number;
  baseFareV2?: number;
  pricePerKmV2?: number;
  waitingChargePerMinute: number;
  freeWaitingMinutes: number;
  baseIncludedKm?: number;
  platformFeeRate?: number;
  rideGstRate?: number;
  platformGstRate?: number;
  cancellationFee: number;
  multiplier: number;
  minDistance: number;
  maxDistance: number;
  createdAt: Date;
  updatedAt: Date;
}

const FareConfigSchema = new Schema<IFareConfig>(
  {
    vehicleType: { type: String, required: true, unique: true, lowercase: true, trim: true },
    baseFare: { type: Number, required: true, default: 0 },
    pricePerKm: { type: Number, required: true, default: 0 },
    durationRatePerMinute: { type: Number, min: 0 },
    baseFareV2: { type: Number, min: 0 },
    pricePerKmV2: { type: Number, min: 0 },
    waitingChargePerMinute: { type: Number, required: true, default: 2 },
    freeWaitingMinutes: { type: Number, required: true, default: 3 },
    // No schema defaults: legacy rows inherit vehicle-specific tariff defaults.
    baseIncludedKm: { type: Number, min: 0 },
    platformFeeRate: { type: Number, min: 0, max: 1 },
    rideGstRate: { type: Number, min: 0, max: 1 },
    platformGstRate: { type: Number, min: 0, max: 1 },
    cancellationFee: { type: Number, required: true, default: 50 },
    multiplier: { type: Number, required: true, default: 1.0 },
    minDistance: { type: Number, required: true, default: 0 },
    maxDistance: { type: Number, required: true, default: 9999 },
  },
  { timestamps: true }
);

const FareConfig = mongoose.models.FareConfig || mongoose.model<IFareConfig>("FareConfig", FareConfigSchema);
export default FareConfig;
