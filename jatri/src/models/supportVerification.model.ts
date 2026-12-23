import mongoose, { Schema } from "mongoose";
const schema = new Schema({
  applicant: { type: Schema.Types.ObjectId, ref: "User", required: true },
  kind: { type: String, enum: ["vendor", "student"], required: true },
  reviewer: { type: Schema.Types.ObjectId, ref: "User", required: true },
  recommendation: { type: String, enum: ["needs_more_information"], required: true },
  reason: { type: String, required: true, maxlength: 1000 },
}, { timestamps: true });
schema.index({ applicant: 1, kind: 1, createdAt: -1 });
export default mongoose.models.SupportVerification || mongoose.model("SupportVerification", schema);
