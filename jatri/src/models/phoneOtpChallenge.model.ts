import mongoose, { Schema, type Model } from "mongoose";

export type PhonePurpose = "login" | "link";
export type PhoneChannel = "sms" | "whatsapp";
export interface PhoneOtpChallengeRecord {
  _id: string; // normalized Indian mobile; one in-flight challenge per number
  challengeId: string;
  purpose: PhonePurpose;
  userId: string | null;
  previousMobile: string | null;
  sessionVersion: number | null;
  codeHash?: string;
  channel: PhoneChannel;
  state: "sending" | "pending" | "verifying" | "consumed" | "failed";
  attempts: number;
  expiresAt: Date;
  nextSendAt: Date;
  cleanupAt: Date;
  providerRequestId?: string;
}

const schema = new Schema<PhoneOtpChallengeRecord>({
  _id: { type: String, required: true },
  challengeId: { type: String, required: true },
  purpose: { type: String, enum: ["login", "link"], required: true },
  userId: { type: String, default: null },
  previousMobile: { type: String, default: null },
  sessionVersion: { type: Number, default: null },
  codeHash: String,
  channel: { type: String, enum: ["sms", "whatsapp"], required: true },
  state: { type: String, enum: ["sending", "pending", "verifying", "consumed", "failed"], required: true },
  attempts: { type: Number, default: 0 },
  expiresAt: { type: Date, required: true },
  nextSendAt: { type: Date, required: true },
  cleanupAt: { type: Date, required: true },
  providerRequestId: String,
}, { versionKey: false });
schema.index({ cleanupAt: 1 }, { expireAfterSeconds: 0 });
const PhoneOtpChallenge = (mongoose.models.PhoneOtpChallenge as Model<PhoneOtpChallengeRecord>) ||
  mongoose.model<PhoneOtpChallengeRecord>("PhoneOtpChallenge", schema);

export default PhoneOtpChallenge;
