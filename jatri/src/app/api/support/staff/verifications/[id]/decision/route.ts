import { boundedText, validId } from "@/lib/supportPolicy";
import { handleSupport, requireRole, response, SupportError } from "@/lib/supportServer";
import User from "@/models/user.model";
import AuditLog from "@/models/auditLog.model";
import { decideVerification } from "@/lib/supportVerificationDecision";
type Context = { params: Promise<{ id: string }> };
export async function GET(_: Request, ctx: Context) {
  return handleSupport(async () => {
    const actor = await requireRole("support", "admin");
    const { id } = await ctx.params;
    if (!validId(id)) throw new SupportError(404, "Application not found");
    const applicant = await User.findOne({ _id: id, "studentVerification.status": "pending" })
      .select("studentVerification.studentName studentVerification.studentIdNumber studentVerification.institutionName studentVerification.verificationMethod updatedAt").lean();
    if (!applicant?.studentVerification) throw new SupportError(404, "Application no longer pending");
    await AuditLog.create({ admin: actor.id, action: "SUPPORT_STUDENT_APPLICATION_VIEW", targetType: "USER", targetId: id });
    return response({ version: applicant.updatedAt, studentName: applicant.studentVerification.studentName,
      studentIdNumber: applicant.studentVerification.studentIdNumber, institutionName: applicant.studentVerification.institutionName,
      verificationMethod: applicant.studentVerification.verificationMethod });
  });
}
export async function POST(req: Request, ctx: Context) {
  return handleSupport(async () => {
    const actor = await requireRole("support", "admin");
    const { id } = await ctx.params;
    const body = await req.json();
    const reason = boundedText(body.reason, 240);
    if (!validId(id) || !["vendor","student"].includes(body.kind) || !["approve","reject"].includes(body.decision) || !reason || reason.length<8 ||
      typeof body.version!=="string" || !Number.isFinite(Date.parse(body.version)))
      throw new SupportError(400, "Choose a decision and enter a reason of 8–240 characters.");
    await decideVerification({ actor: actor.id, applicant: id, kind: body.kind, decision: body.decision, reason,
      version: body.version, issuerReference: boundedText(body.issuerReference, 120) ?? undefined, confirmed: body.confirmed===true });
    return response({ message: body.decision === "approve" ? "Verification approved." : "Verification rejected. Applicant can re-submit." });
  });
}
