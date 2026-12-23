import SupportCase from "@/models/supportCase.model";
import { boundedText, validId, conversation } from "@/lib/supportPolicy";
import { handleSupport, requireRole, response, SupportError } from "@/lib/supportServer";
type Context = { params: Promise<{ id: string }> };
export async function GET(_: Request, ctx: Context) {
  return handleSupport(async () => {
    const actor = await requireRole("user", "vendor");
    const { id } = await ctx.params;
    if (!validId(id)) throw new SupportError(404, "Request not found");
    const ticket = await SupportCase.findOne({ _id: id, requester: actor.id }).lean();
    if (!ticket) throw new SupportError(404, "Request not found");
    return response({ ticket: conversation(ticket) });
  });
}
export async function POST(req: Request, ctx: Context) {
  return handleSupport(async () => {
    const actor = await requireRole("user", "vendor");
    const { id } = await ctx.params;
    const text = boundedText((await req.json()).text, 2000);
    if (!text) throw new SupportError(400, "Enter a message");
    if (!validId(id)) throw new SupportError(404, "Request not found");
    const ticket = await SupportCase.findOneAndUpdate({ _id: id, requester: actor.id, status: { $ne: "resolved" }, "messages.99": { $exists: false } },
      { $push: { messages: { author: actor.id, side: "requester", text, at: new Date() } } }, { returnDocument: 'after' }).lean();
    if (!ticket) throw new SupportError(409, "Request unavailable, closed or full. Start a new request if needed.");
    return response({ ticket: conversation(ticket) });
  });
}
