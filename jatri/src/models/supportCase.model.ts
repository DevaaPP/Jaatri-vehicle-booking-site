import mongoose, { Schema } from "mongoose";

const message = new Schema({
  author: { type: Schema.Types.ObjectId, ref: "User", required: true },
  side: { type: String, enum: ["requester", "staff"], required: true },
  text: { type: String, required: true, maxlength: 2000 },
  clientRequestId: { type: String },
  at: { type: Date, default: Date.now },
}, { _id: false });
const event = new Schema({
  actor: { type: Schema.Types.ObjectId, ref: "User", required: true },
  action: { type: String, required: true },
  reason: { type: String, maxlength: 240 },
  at: { type: Date, default: Date.now },
}, { _id: false });
const schema = new Schema({
  requester: { type: Schema.Types.ObjectId, ref: "User", required: true, immutable: true },
  clientRequestId: { type: String, immutable: true },
  issueKey: { type: String, immutable: true },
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
schema.index({ requester: 1, clientRequestId: 1 }, { unique: true, partialFilterExpression: { clientRequestId: { $type: "string" } } });
schema.index({ status: 1, assignedTo: 1, updatedAt: -1 });
schema.index({ requester: 1, booking: 1, issueKey: 1 }, { unique: true, partialFilterExpression: { booking: { $type: "objectId" }, issueKey: { $type: "string" }, status: { $in: ["open", "in_progress", "escalated"] } } });
export default mongoose.models.SupportCase || mongoose.model("SupportCase", schema);
