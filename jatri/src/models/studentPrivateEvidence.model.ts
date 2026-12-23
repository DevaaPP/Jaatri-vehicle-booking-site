import mongoose, { Schema } from "mongoose";

const schema = new Schema({
  owner: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
  bytes: { type: Buffer, required: true, select: false },
  mime: { type: String, enum: ["image/jpeg", "image/png"], required: true },
  sha256: { type: String, required: true, immutable: true },
  expiresAt: { type: Date, required: true },
}, { timestamps: true });
schema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
schema.index({ owner: 1, createdAt: -1 });
export default mongoose.models.StudentPrivateEvidence || mongoose.model("StudentPrivateEvidence", schema);

export function evidenceMime(bytes: Buffer): "image/jpeg" | "image/png" | null {
  if (bytes.length >= 12 && bytes.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10]))) return "image/png";
  if (bytes.length >= 4 && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255 && bytes[bytes.length - 2] === 255 && bytes[bytes.length - 1] === 217) return "image/jpeg";
  return null;
}
