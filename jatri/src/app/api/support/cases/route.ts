import { rateLimiter } from "@/lib/rateLimit";
import SupportCase from "@/models/supportCase.model";
import Booking from "@/models/booking.model";
import { boundedText, categories, validId, validRequestId, ownBooking, caseSummaryFields, conversation, requesterCaseSummary } from "@/lib/supportPolicy";
import { getSupportIssue } from "@/lib/supportIssues";
import { handleSupport, requireRole, response, SupportError } from "@/lib/supportServer";

export async function GET(req?: Request) {
  return handleSupport(async () => {
    const actor = await requireRole("user", "vendor");
    const params = req ? new URL(req.url).searchParams : new URLSearchParams();
    const selected = params.get("ticket");
    const knownVersion = params.get("version");
    if (selected && !validId(selected)) throw new SupportError(404, "Request not found");
    const cases = await SupportCase.find({ requester: actor.id }).select(caseSummaryFields).sort({ updatedAt: -1, _id: -1 }).limit(100).lean();
    const summaries = cases.map(requesterCaseSummary);
    if (!selected) return response({ cases: summaries });
    const match = summaries.find(c => c.id === selected);
    if (match && new Date(match.updatedAt).toISOString() === knownVersion)
      return response({ cases: summaries, selectedUnchanged: true });
    const ticket = await SupportCase.findOne({ _id: selected, requester: actor.id }).lean();
    return response({ cases: summaries, selected: ticket ? {...conversation(ticket),...requesterCaseSummary(ticket)} : null });
  });
}
export async function POST(req: Request) {
  return handleSupport(async () => {
    const actor = await requireRole("user", "vendor");
    const body = await req.json();
    const { bookingId, requestId, issueKey } = body;
    const issue = issueKey !== undefined ? getSupportIssue(issueKey, actor.role, !!bookingId) : undefined;
    if(issueKey!==undefined&&!issue)throw new SupportError(400,"Choose a valid help issue for this account and trip.");
    const category=issue?.category??body.category;
    if (requestId !== undefined && !validRequestId(requestId)) throw new SupportError(400, "Invalid request reference.");
    if (requestId || (issue && bookingId)) {
      await SupportCase.init();
      const indexes = await SupportCase.collection.indexes();
      if (requestId&&!indexes.some(i=>i.unique===true&&i.key?.requester===1&&i.key?.clientRequestId===1)) throw new SupportError(503, "Conversation retry protection unavailable. Try again later.");
      if(issue&&bookingId&&!indexes.some(i=>i.unique===true&&i.key?.requester===1&&i.key?.booking===1&&i.key?.issueKey===1))throw new SupportError(503,"Conversation deduplication unavailable. Try again later.");
    }
    const subject = issue?.title ?? boundedText(body.subject, 120);
    const text = boundedText(body.text, 2000) || (issue && (body.text===undefined||typeof body.text==="string"&&!body.text.trim()) ? "I need help with "+issue.title.toLowerCase()+"." : null);
    if (!subject || !text || !categories.includes(category)) throw new SupportError(400, "Enter a category, subject and message.");
    const replay = async () => {
      if (!requestId) return null;
      const existing = await SupportCase.findOne({ requester: actor.id, clientRequestId: requestId }).lean();
      if (!existing) return null;
      if (existing.issueKey !== issue?.key || existing.subject !== subject || existing.category !== category || (String(existing.booking || "") !== String(bookingId || "")) || existing.messages[0]?.text !== text)
        throw new SupportError(409, "This request reference was already used for a different ticket.");
      return response({ ticket: requesterCaseSummary(existing) });
    };
    const previous = await replay();
    if (previous) return previous;
    if (!rateLimiter.check("support:create:"+actor.id, 5, 60000).allowed) throw new SupportError(429, "Too many requests. Try again in a minute.");
    if (bookingId && (!validId(bookingId) || !await Booking.exists(issue?{_id:bookingId,[actor.role==="vendor"?"driver":"user"]:actor.id}:ownBooking(bookingId, actor.id)))) throw new SupportError(404, "Ride not found");
    const activeIssue = async () => issue&&bookingId ? SupportCase.findOne({ requester:actor.id,booking:bookingId,issueKey:issue.key,status:{$in:["open","in_progress","escalated"]} }).lean() : null;
    const pending = await activeIssue();
    if(pending)return response({ticket:requesterCaseSummary(pending),existingConversation:true});
    if (await SupportCase.countDocuments({ requester: actor.id, status: { $ne: "resolved" } }) >= 20) throw new SupportError(429, "Please follow up on an existing request.");
    try {
    const ticket = await SupportCase.create({ requester: actor.id, ...(requestId?{clientRequestId:requestId}:{}), ...(issue?{issueKey:issue.key}:{}), requesterRole: actor.role, category, subject, ...(bookingId ? { booking: bookingId } : {}),
      messages: [{ author: actor.id, side: "requester", text }], events: [{ actor: actor.id, action: "created" }] });
    return response({ ticket: requesterCaseSummary(ticket) }, 201);
    } catch (error: any) { if(error?.code===11000){const existing=await replay();if(existing)return existing;const open=await activeIssue();if(open)return response({ticket:requesterCaseSummary(open),existingConversation:true});} throw error; }
  });
}
