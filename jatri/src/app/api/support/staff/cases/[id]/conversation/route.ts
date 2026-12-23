import SupportCase from "@/models/supportCase.model";
import { validId, isStaff, caseScope, staffConversation } from "@/lib/supportPolicy";
import { handleSupport, requireRole, response, SupportError, audit } from "@/lib/supportServer";
type Context = { params: Promise<{ id: string }> };

// Refresh only the assigned conversation, never the linked ride or its data.
export async function GET(_: Request, ctx: Context) {
  return handleSupport(async () => {
    const actor = await requireRole("support", "admin");
    const { id } = await ctx.params;
    if (!validId(id) || !isStaff(actor.role)) throw new SupportError(404, "Request not found");
    const ticket = await SupportCase.findOne(caseScope(id, actor.role, actor.id)).lean();
    if (!ticket) throw new SupportError(404, "Request no longer assigned");
    await audit(actor.id, "SUPPORT_CASE_VIEW", id);
    return response({ ticket: staffConversation(ticket,actor.id) });
  });
}
