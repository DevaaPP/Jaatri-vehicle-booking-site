import SupportCase from "@/models/supportCase.model";
import { caseListScope, caseSummary, caseSummaryFields, isStaff } from "@/lib/supportPolicy";
import { handleSupport, requireRole, response } from "@/lib/supportServer";
export async function GET() {
  return handleSupport(async () => {
    const actor = await requireRole("support", "admin");
    if (!isStaff(actor.role)) return response({ error: "Access denied" }, 403);
    const cases = await SupportCase.find(caseListScope(actor.role, actor.id)).select(caseSummaryFields).sort({ updatedAt: -1 }).limit(100).lean();
    return response({ cases: cases.map(caseSummary) });
  });
}
