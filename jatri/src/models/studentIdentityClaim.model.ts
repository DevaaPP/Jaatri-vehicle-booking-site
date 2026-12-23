import mongoose, { Schema } from "mongoose";
// One active manual verification claim per normalized issuer + enrollment identifier.
const schema = new Schema({
  key: { type: String, required: true, unique: true },
  owner: { type: Schema.Types.ObjectId, ref: "User", required: true },
  expiresAt: { type: Date, required: true },
}, { timestamps: true });
schema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
export default mongoose.models.StudentIdentityClaim || mongoose.model("StudentIdentityClaim", schema);
