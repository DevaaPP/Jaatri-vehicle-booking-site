import User from "@/models/user.model";
import Evidence from "@/models/studentPrivateEvidence.model";
import AuditLog from "@/models/auditLog.model";
import { validId } from "@/lib/supportPolicy";
import { handleSupport, requireRole, SupportError } from "@/lib/supportServer";
type Context = { params: Promise<{ id: string }> };

export async function GET(_: Request, ctx: Context) {
  return handleSupport(async () => {
    const actor = await requireRole("support", "admin");
    const { id } = await ctx.params;
    if (!validId(id)) throw new SupportError(404, "Application not found");
    const applicant = await User.findOne({ _id:id, isEmailVerified:true, "studentVerification.status": "pending" })
      .select("studentVerification.privateEvidenceId studentVerification.submittedAt").lean();
    if (!applicant?.studentVerification?.privateEvidenceId || !applicant.studentVerification.submittedAt)
      throw new SupportError(409, "Ask the applicant to submit current enrollment evidence privately.");
    const evidence = await Evidence.findOne({ _id: applicant.studentVerification.privateEvidenceId, owner: id, expiresAt: { $gt: new Date() } }).select("+bytes");
    if (!evidence) throw new SupportError(404, "Private evidence not available; request re-submission.");
    await AuditLog.create({ admin: actor.id, action: "SUPPORT_STUDENT_EVIDENCE_VIEW", targetType: "USER", targetId: id,
      metadata: { evidenceId: String(evidence._id), sha256: evidence.sha256, submittedAt: applicant.studentVerification.submittedAt.toISOString() } });
    const bytes = Uint8Array.from(evidence.bytes);
    return new Response(bytes, { headers: {
      "Content-Type": evidence.mime, "Content-Length": String(bytes.length),
      "Content-Disposition": 'inline; filename="enrollment-evidence.'+(evidence.mime==="image/png"?"png":"jpg")+'"',
      "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'; sandbox",
      "Referrer-Policy": "no-referrer",
    } });
  });
}
