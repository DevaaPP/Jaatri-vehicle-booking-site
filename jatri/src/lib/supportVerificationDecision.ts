import { createHash, randomUUID } from "node:crypto";
import mongoose from "mongoose";
import User from "@/models/user.model";
import AuditLog from "@/models/auditLog.model";
import Evidence from "@/models/studentPrivateEvidence.model";
import StudentIdentityClaim from "@/models/studentIdentityClaim.model";
import VendorVerificationEvidence from "@/models/vendorVerificationEvidence.model";
import VehicleDocument from "@/models/vehicleDocument.model";
import Vehicle from "@/models/vehicle.model";
import PartnerBank from "@/models/partnerBank.model";
import { SupportError } from "@/lib/supportServer";

type Decision = "approve" | "reject";
type Input = { actor: string; applicant: string; kind: "vendor" | "student"; decision: Decision; reason: string; version: string; issuerReference?: string; confirmed?: boolean };

const cleanIdentity = (value: string) => value.normalize("NFKC").trim().toLowerCase().replace(/\s+/g, " ");
const rc = (value?: string) => value?.toUpperCase().replace(/[^A-Z0-9]/g, "");
const mandatory = ["license", "rc", "insurance", "puc", "fitness", "permit"] as const;
const requiredChecks = ["identity", "drivingLicence", "face", "background", "address", "rc", "insurance", "puc", "fitness", "permit", "vehicleInspection"];
export async function decideVerification(input: Input) {
  if (input.kind === "student" && input.decision === "approve") {
    await StudentIdentityClaim.init();
    const indexes = await StudentIdentityClaim.collection.indexes();
    if (!indexes.some(i=>i.unique===true && i.key?.key===1)) throw new SupportError(503, "Student identity uniqueness is unavailable; approval paused.");
  }
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      // Read the persisted actor again inside the decision transaction; role changes
      // do not grant standing authority to an old JWT or an already-open tab.
      const reviewer = await User.findById(input.actor).select("role isEmailVerified").session(session).lean();
      if (!reviewer || !["admin","support"].includes(reviewer.role) || (reviewer.role === "support" && !reviewer.isEmailVerified))
        throw new SupportError(403, "Staff access required.");
      if (input.actor === input.applicant) throw new SupportError(403, "You cannot review your own account.");
      const now = new Date();
      if (input.kind === "student") {
        const current = await User.findOne({ _id: input.applicant, "studentVerification.status": "pending" }).session(session).lean();
        const student = current?.studentVerification;
        if (!student || !current || current.updatedAt?.toISOString() !== input.version) throw new SupportError(409, "Application changed. Refresh before deciding.");
        let evidenceMetadata: Record<string, unknown> = {};
        const expiresAt = new Date(now.getTime()+365*86400000);
        if (input.decision === "approve") {
          if (!current.isEmailVerified) throw new SupportError(409, "The applicant must verify their account email.");
          if (student.verificationMethod === "institutional_email") throw new SupportError(409, "The applicant must complete their institutional email OTP. Staff cannot bypass it.");
          if (!["student_id","enrollment_document"].includes(student.verificationMethod || "") || !student.studentIdNumber || !student.institutionName || !student.studentName || !student.submittedAt || !student.privateEvidenceId)
            throw new SupportError(409, "Request a private enrollment image, current student ID, and institution name.");
          const evidence = await Evidence.findOne({ _id: student.privateEvidenceId, owner: current._id, expiresAt: { $gt: now } }).session(session).lean();
          if (!evidence) throw new SupportError(409, "The private enrollment evidence expired or is unavailable. Request a fresh submission.");
          const viewed = await AuditLog.exists({ admin: input.actor, targetId: input.applicant, action: "SUPPORT_STUDENT_EVIDENCE_VIEW",
            "metadata.evidenceId": String(evidence._id), "metadata.sha256": evidence.sha256, "metadata.submittedAt": student.submittedAt.toISOString() }).session(session);
          if (!viewed) throw new SupportError(409, "Open the current private evidence before deciding.");
          if (!input.confirmed || !input.issuerReference || input.issuerReference.length < 8) throw new SupportError(400, "Independently confirm current enrollment with the institution and provide its non-sensitive verification reference. Uploaded evidence alone is insufficient.");
          const key = createHash("sha256").update(cleanIdentity(student.institutionName)+"\0"+cleanIdentity(student.studentIdNumber)).digest("hex");
          const duplicate = await User.exists({ _id: { $ne: current._id }, isStudent: true, "studentVerification.institutionName": student.institutionName, "studentVerification.studentIdNumber": student.studentIdNumber }).collation({ locale: "en", strength: 2 }).session(session);
          if (duplicate) throw new SupportError(409, "This student identity is already linked to an active account.");
          try {
            // Unique claim closes concurrent manual approvals for the same identity.
            await StudentIdentityClaim.findOneAndUpdate({ key, $or: [{ owner: current._id }, { expiresAt: { $lte: now } }] },
              { $set: { owner: current._id, expiresAt }, $setOnInsert: { key } }, { upsert: true, session, returnDocument: "after" });
          } catch (error: any) {
            if (error?.code === 11000) throw new SupportError(409, "This student identity is already claimed.");
            throw error;
          }
          evidenceMetadata = { evidenceId: String(evidence._id), sha256: evidence.sha256, issuerReference: input.issuerReference, confirmedCurrentEnrollment: true };
        }
        const approved = input.decision === "approve";
        const change = approved ? { $set: { isStudent: true, "studentVerification.status": "verified",
          "studentVerification.verifiedAt": now, "studentVerification.expiresAt": expiresAt,
          "studentVerification.verificationReference": "JAATRI-STU-"+randomUUID(),
          studentDetails: { eduEmail: student.eduEmail, institution: student.institutionName, verifiedAt: now, expiresAt } },
          $unset: { "studentVerification.rejectionReason": 1, "studentVerification.activationOtp": 1, "studentVerification.activationOtpExpiresAt": 1 } }
          : { $set: { isStudent: false, "studentVerification.status": "rejected", "studentVerification.rejectionReason": input.reason },
            $unset: { "studentVerification.activationOtp": 1, "studentVerification.activationOtpExpiresAt": 1 } };
        const result = await User.updateOne({ _id: current._id, updatedAt: current.updatedAt, "studentVerification.status": "pending" }, change, { session, runValidators: true });
        if (result.modifiedCount !== 1) throw new SupportError(409, "Application changed. Refresh before deciding.");
        await AuditLog.create([{ admin: input.actor, action: approved ? "SUPPORT_APPROVE_STUDENT" : "SUPPORT_REJECT_STUDENT",
          targetType: "USER", targetId: input.applicant, reason: input.reason,
          beforeState: { status: "pending" }, afterState: { status: approved ? "verified" : "rejected" }, metadata: evidenceMetadata }], { session });
        return;
      }

      const vendor = await User.findOne({ _id: input.applicant, role: "vendor", vendorStatus: "pending" }).session(session).lean();
      if (!vendor || vendor.updatedAt?.toISOString() !== input.version) throw new SupportError(409, "Partner application changed. Refresh before deciding.");
      const approved = input.decision === "approve";
      let metadata: Record<string, unknown> = {};
      if (approved) {
        if (vendor.isVendorBlocked) throw new SupportError(409, "The partner is restricted. Support approval cannot remove an operational block.");
        const docs = await VehicleDocument.findOne({ owner: vendor._id }).session(session).lean();
        if (!docs || !docs.rcNumber) throw new SupportError(409, "Verified registration evidence tied to a specific vehicle is required.");
        const vehicles = await Vehicle.find({ owner: vendor._id, isActive: true, status: { $in: ["pending", "approved"] } }).session(session).lean();
        const matches = vehicles.filter(v=>rc(v.number)===rc(docs.rcNumber));
        if (matches.length!==1) throw new SupportError(409, "Registration must match exactly one active, non-rejected vehicle.");
        const vehicle = matches[0];
        if (vehicles.some(v=>String(v._id)!==String(vehicle._id) && v.status==="approved")) throw new SupportError(409, "Another active vehicle is already approved. Verify all active vehicle eligibility separately before approving this partner.");
        // Owner-scoped legacy docs and status booleans are not proof. Require an
        // independent server-side provider attestation bound to BOTH record versions.
        const proof = await VendorVerificationEvidence.findOne({ applicant: vendor._id, vehicle: vehicle._id, status: "verified",
          documentVersion: docs.updatedAt, vehicleVersion: vehicle.updatedAt, verifiedAt: { $lte: now }, validUntil: { $gt: now },
          checks: { $all: requiredChecks } }).session(session).lean();
        if (!proof) throw new SupportError(409, "Independent per-vehicle identity, licence, RC, insurance, permit, fitness and inspection evidence is missing or stale. Submit verified provider evidence before approval.");
        const missing = mandatory.filter(k => {
          const status = docs[(k+"Status") as keyof typeof docs];
          const expiry = docs[(k+"Expiry") as keyof typeof docs];
          return status !== "verified" || !(expiry instanceof Date) || expiry.getTime() <= now.getTime();
        });
        if (missing.length) throw new SupportError(409, "Missing, unverified or expired documents: "+missing.join(", ")+".");
        if (docs.insuranceType !== "commercial" || docs.policeVerificationStatus !== "verified" || vendor.videoKycStatus !== "approved")
          throw new SupportError(409, "Commercial insurance, background verification and approved face/video KYC are required.");
        const bank = await PartnerBank.exists({ owner: vendor._id, status: "verified" }).session(session);
        if (!bank) throw new SupportError(409, "Bank verification is incomplete. Support cannot approve bank or payout details.");
        const documentLock = await VehicleDocument.updateOne({ _id: docs._id, updatedAt: docs.updatedAt }, { $set: { status: "approved" } }, { session });
        if (documentLock.matchedCount !== 1) throw new SupportError(409, "Document evidence changed. Refresh before deciding.");
        if (vehicle.status === "pending") {
          const result = await Vehicle.updateOne({ _id: vehicle._id, owner: vendor._id, updatedAt: vehicle.updatedAt, status: "pending", isActive: true }, { $set: { status: "approved" } }, { session });
          if (result.modifiedCount !== 1) throw new SupportError(409, "Vehicle changed. Refresh and recheck the evidence.");
        }
        metadata = { vehicleId: String(vehicle._id), evidenceId: String(proof._id), source: proof.source };
      }
      const change = approved ? { $set: { vendorStatus: "approved", vendorApprovedAt: now, vendorOnboardingStep: 4,
        "driverVerificationStatus.identity": "verified", "driverVerificationStatus.drivingLicense": "verified",
        "driverVerificationStatus.face": "verified", "driverVerificationStatus.background": "verified",
        "driverVerificationStatus.address": "verified", "driverVerificationStatus.bank": "verified", "driverVerificationStatus.vehicle": "verified" } }
        : { $set: { vendorStatus: "rejected", vendorRejectionReason: input.reason, isOnline: false } };
      const result = await User.updateOne({ _id: vendor._id, updatedAt: vendor.updatedAt, vendorStatus: "pending" }, change, { session, runValidators: true });
      if (result.modifiedCount !== 1) throw new SupportError(409, "Application changed. Refresh before deciding.");
      await AuditLog.create([{ admin: input.actor, action: approved ? "SUPPORT_APPROVE_VENDOR" : "SUPPORT_REJECT_VENDOR",
        targetType: "VENDOR", targetId: input.applicant, reason: input.reason,
        beforeState: { status: "pending" }, afterState: { status: approved ? "approved" : "rejected" }, metadata }], { session });
    });
  } finally { await session.endSession(); }
}
