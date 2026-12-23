import mongoose from "mongoose";
import User from "@/models/user.model";
import Booking from "@/models/booking.model";
import SupportCase from "@/models/supportCase.model";
import AuditLog from "@/models/auditLog.model";
import { boundedText } from "@/lib/supportPolicy";
import { handleSupport, requireRole, response, SupportError } from "@/lib/supportServer";
export async function GET() {
  return handleSupport(async () => {
    await requireRole("admin");
    const staff = await User.find({ role: "support" }).select("_id name email").sort({ name: 1 }).limit(200).lean();
    return response({ staff });
  });
}
export async function POST(req: Request) {
  return handleSupport(async () => {
    const actor = await requireRole("admin");
    const { action, email: rawEmail, reason: rawReason } = await req.json();
    const email = boundedText(rawEmail, 254)?.toLowerCase(), reason = boundedText(rawReason, 1000);
    if (!email || !reason || !["grant", "revoke"].includes(action)) throw new SupportError(400, "Enter the account email and a reason.");
    const session = await mongoose.startSession();
    try {
      await session.withTransaction(async () => {
        const role = action === "grant" ? "user" : "support";
        const target = await User.findOneAndUpdate({ email, role, ...(action === "grant" ? { isEmailVerified: true, isMobileVerified: { $ne: true }, mobileNumber: { $in: [null, ""] }, vendorStatus: { $nin: ["pending", "approved"] } } : {}) },
          { $set: { role: action === "grant" ? "support" : "user", isOnline: false } }, { session, returnDocument: 'after' });
        if (!target) throw new SupportError(409, "Use an existing verified non-vendor account without a linked phone to grant access, or an existing support account to revoke access.");
        if (action === "grant" && await Booking.exists({ $or: [{ user: target._id }, { driver: target._id }] }).session(session)) throw new SupportError(409, "Use a dedicated account without prior ride history.");
        if (action === "revoke") await SupportCase.updateMany({ assignedTo: target._id, status: { $in: ["in_progress", "escalated"] } },
          { $set: { status: "open", assignedTo: null }, $push: { events: { actor: actor.id, action: "staff_revoked", at: new Date() } } }, { session });
        await AuditLog.create([{ admin: actor.id, action: action === "grant" ? "SUPPORT_ROLE_GRANTED" : "SUPPORT_ROLE_REVOKED", targetType: "USER", targetId: String(target._id), reason,
          beforeState: { role }, afterState: { role: target.role } }], { session });
      });
    } finally { await session.endSession(); }
    return response({ message: "Staff access updated. Support permissions are checked against the database." });
  });
}
