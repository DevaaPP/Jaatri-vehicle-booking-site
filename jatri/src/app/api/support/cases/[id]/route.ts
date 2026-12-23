import SupportCase from "@/models/supportCase.model";
import { boundedText, validId, validRequestId, conversation, requesterCaseSummary } from "@/lib/supportPolicy";
import { handleSupport, requireRole, response, SupportError } from "@/lib/supportServer";
type Context = { params: Promise<{ id: string }> };
export async function GET(_: Request, ctx: Context) {
  return handleSupport(async () => {
    const actor = await requireRole("user", "vendor");
    const { id } = await ctx.params;
    if (!validId(id)) throw new SupportError(404, "Request not found");
    const ticket = await SupportCase.findOne({ _id: id, requester: actor.id }).lean();
    if (!ticket) throw new SupportError(404, "Request not found");
    return response({ ticket: {...conversation(ticket),...requesterCaseSummary(ticket)} });
  });
}
export async function POST(req: Request, ctx: Context) {
  return handleSupport(async () => {
    const actor = await requireRole("user", "vendor");
    const { id } = await ctx.params;
    const body = await req.json();
    const text = boundedText(body.text, 2000);
    const requestId = body.requestId;
    if (requestId !== undefined && !validRequestId(requestId)) throw new SupportError(400, "Invalid message reference.");
    if (!text) throw new SupportError(400, "Enter a message");
    if (!validId(id)) throw new SupportError(404, "Request not found");
    const ticket = await SupportCase.findOneAndUpdate({ _id: id, requester: actor.id, status: { $ne: "resolved" }, "messages.99": { $exists: false }, ...(requestId ? { "messages.clientRequestId": { $ne: requestId } } : {}) },
      { $push: { messages: { author: actor.id, side: "requester", text, ...(requestId ? {clientRequestId:requestId}:{}), at: new Date() } } }, { returnDocument: 'after' }).lean();
    if (!ticket && requestId) {
      const replay = await SupportCase.findOne({ _id:id, requester:actor.id, messages:{ $elemMatch:{clientRequestId:requestId, side:"requester"} } }).lean();
      if (replay) {
        const old = replay.messages.find((m:any)=>m.clientRequestId===requestId&&m.side==="requester");
        if(old?.text!==text)throw new SupportError(409,"This message reference was already used.");
        return response({ticket:{...conversation(replay),...requesterCaseSummary(replay)}});
      }
    }
    if (!ticket) throw new SupportError(409, "Request unavailable, closed or full. Start a new request if needed.");
    return response({ ticket: {...conversation(ticket),...requesterCaseSummary(ticket)} });
  });
}
