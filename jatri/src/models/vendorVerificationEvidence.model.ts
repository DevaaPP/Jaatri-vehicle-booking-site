import mongoose, { Schema } from "mongoose";
// Reserved for a trusted server-side verification provider. There is intentionally
// NO applicant or support write endpoint for these attestations.
const schema = new Schema({
  applicant: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
  vehicle: { type: Schema.Types.ObjectId, ref: "Vehicle", required: true, index: true },
  source: { type: String, enum: ["government_registry", "accredited_verification_provider"], required: true },
  receipt: { type: String, required: true },
  documentVersion: { type: Date, required: true },
  vehicleVersion: { type: Date, required: true },
  verifiedAt: { type: Date, required: true },
  validUntil: { type: Date, required: true },
  status: { type: String, enum: ["verified", "revoked"], required: true },
  checks: [{ type: String, enum: ["identity", "drivingLicence", "face", "background", "address", "rc", "insurance", "puc", "fitness", "permit", "vehicleInspection"] }],
}, { timestamps: true });
schema.index({ applicant: 1, vehicle: 1, status: 1, validUntil: 1 });
export default mongoose.models.VendorVerificationEvidence || mongoose.model("VendorVerificationEvidence", schema);
