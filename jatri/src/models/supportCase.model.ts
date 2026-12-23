import mongoose, { Schema } from "mongoose";

const message = new Schema({
  author: { type: Schema.Types.ObjectId, ref: "User", required: true },
  side: { type: String, enum: ["requester", "staff"], required: true },
  text: { type: String, required: true, maxlength: 2000 },
  at: { type: Date, default: Date.now },
}, { _id: false });
const event = new Schema({
  actor: { type: Schema.Types.ObjectId, ref: "User", required: true },
  action: { type: String, required: true },
  at: { type: Date, default: Date.now },
}, { _id: false });
const schema = new Schema({
  requester: { type: Schema.Types.ObjectId, ref: "User", required: true, immutable: true },
  requesterRole: { type: String, enum: ["user", "vendor"], required: true, immutable: true },
  booking: { type: Schema.Types.ObjectId, ref: "Booking", immutable: true },
  category: { type: String, enum: ["ride", "payment", "verification", "account", "other"], required: true },
  subject: { type: String, required: true, maxlength: 120 },
  status: { type: String, enum: ["open", "in_progress", "escalated", "resolved"], default: "open" },
  assignedTo: { type: Schema.Types.ObjectId, ref: "User", default: null },
  messages: [message],
  events: [event],
}, { timestamps: true });
schema.index({ requester: 1, updatedAt: -1 });
schema.index({ status: 1, assignedTo: 1, updatedAt: -1 });
export default mongoose.models.SupportCase || mongoose.model("SupportCase", schema);
