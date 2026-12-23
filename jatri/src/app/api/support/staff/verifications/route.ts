import Evidence from "@/models/studentPrivateEvidence.model";
import User from "@/models/user.model";
import SupportVerification from "@/models/supportVerification.model";
import { boundedText, validId } from "@/lib/supportPolicy";
import { handleSupport, requireRole, response, SupportError, audit } from "@/lib/supportServer";
const pending = (kind: string) => kind === "vendor" ? { role:"vendor", vendorStatus: "pending" } : { "studentVerification.status": "pending" };
export async function GET() {
  return handleSupport(async () => {
    const actor = await requireRole("support", "admin");
    // No ID documents, bank data, phone numbers or document URLs leave this endpoint.
    const [vendors, students] = await Promise.all([
      User.find(pending("vendor")).select("_id name vendorOnboardingStep videoKycStatus driverVerificationStatus updatedAt").limit(50).lean(),
      User.find(pending("student")).select("_id name studentVerification.status studentVerification.verificationMethod studentVerification.institutionName studentVerification.submittedAt studentVerification.privateEvidenceId updatedAt").limit(50).lean(),
    ]);
    const ids = [...vendors, ...students].map(u => u._id);
    const reviews = await SupportVerification.aggregate([
      { $match: { applicant: { $in: ids } } },
      { $sort: { createdAt: -1 } },
      { $group: { _id: { applicant: "$applicant", kind: "$kind" }, review: { $first: "$$ROOT" } } },
      { $project: { _id: 0, applicant: "$_id.applicant", kind: "$_id.kind", recommendation: "$review.recommendation", reason: "$review.reason", createdAt: "$review.createdAt" } },
    ]);
    await audit(actor.id, "SUPPORT_VERIFICATION_QUEUE_VIEW", actor.id, "VERIFICATION_QUEUE");
    const privateIds = students.map(s=>s.studentVerification?.privateEvidenceId).filter(Boolean);
    const evidence = await Evidence.find({ _id: { $in: privateIds }, expiresAt: { $gt: new Date() } }).select("_id owner").lean();
    const safeStudents = students.map(s=>{
      const verification = s.studentVerification;
      const canViewEvidence = evidence.some(e=>String(e._id)===String(verification?.privateEvidenceId) && String(e.owner)===String(s._id));
      return { _id:s._id, name:s.name, updatedAt:s.updatedAt, canViewEvidence,
        studentVerification: { status:verification?.status, verificationMethod:verification?.verificationMethod,
          institutionName:verification?.institutionName, submittedAt:verification?.submittedAt } };
    });
    return response({ vendors, students: safeStudents, reviews });
  });
}
export async function POST(req: Request) {
  return handleSupport(async () => {
    const actor = await requireRole("support", "admin");
    const { applicant, kind, recommendation, reason: raw } = await req.json();
    const reason = boundedText(raw, 1000);
    if (!validId(applicant) || !["vendor", "student"].includes(kind) || recommendation !== "needs_more_information" || !reason)
      throw new SupportError(400, "Explain what additional information is needed.");
    if (!await User.exists({ _id: applicant, ...pending(kind) })) throw new SupportError(409, "This application is no longer pending.");
    await SupportVerification.create({ applicant, kind, reviewer: actor.id, recommendation, reason });
    return response({ message: "Request for additional information recorded." }, 201);
  });
}
