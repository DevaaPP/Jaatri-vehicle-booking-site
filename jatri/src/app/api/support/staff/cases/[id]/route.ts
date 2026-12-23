import { notifySupportChanged } from "@/lib/supportHint";
import SupportCase from "@/models/supportCase.model";
import Booking from "@/models/booking.model";
import { boundedText, validId, caseScope, conversation, ownBooking, rideSummary, isStaff } from "@/lib/supportPolicy";
import { handleSupport, requireRole, response, SupportError, audit } from "@/lib/supportServer";
type Context = { params: Promise<{ id: string }> };
export async function GET(_: Request, ctx: Context) {
  return handleSupport(async () => {
    const actor = await requireRole("support", "admin");
    const { id } = await ctx.params;
    if (!validId(id) || !isStaff(actor.role)) throw new SupportError(404, "Request not found");
    const ticket = await SupportCase.findOne(caseScope(id, actor.role, actor.id)).lean();
    if (!ticket) throw new SupportError(404, "Claim an open request to view it.");
    await audit(actor.id, "SUPPORT_CASE_VIEW", id);
    const booking = ticket.booking && await Booking.findOne(ownBooking(String(ticket.booking), String(ticket.requester)))
      .select("_id status paymentStatus fare pickupAddress dropAddress createdAt scheduledPickupTime acceptedAt startedAt completedAt cancelledAt").lean();
    if (booking) await audit(actor.id, "SUPPORT_RIDE_VIEW", String(booking._id), "BOOKING");
    return response({ ticket: conversation(ticket), ride: booking ? rideSummary(booking, ticket.category) : null });
  });
}
export async function PATCH(req: Request, ctx: Context) {
  return handleSupport(async () => {
    const actor = await requireRole("support", "admin");
    const { id } = await ctx.params;
    const { action, text } = await req.json();
    if (!validId(id) || !isStaff(actor.role)) throw new SupportError(404, "Request not found");
    const event = { actor: actor.id, action, at: new Date() };
    let filter: object, update: object;
    if (action === "claim") {
      filter = { _id: id, assignedTo: null, status: "open" };
      update = { $set: { assignedTo: actor.id, status: "in_progress" }, $push: { events: event } };
    } else if (action === "reply") {
      const message = boundedText(text, 2000);
      if (!message) throw new SupportError(400, "Enter a message");
      filter = { ...caseScope(id, actor.role, actor.id), status: { $in: ["in_progress", "escalated"] }, "messages.99": { $exists: false } };
      if (actor.role === "support") filter = { ...filter, assignedTo: actor.id };
      update = { $push: { messages: { author: actor.id, side: "staff", text: message, at: new Date() }, events: event } };
    } else if (action === "resolve" || action === "escalate") {
      if (action === "resolve" && actor.role === "support") filter = { ...caseScope(id, actor.role, actor.id), status: "in_progress" };
      else if (action === "escalate") filter = { ...caseScope(id, actor.role, actor.id), status: "in_progress" };
      else filter = { ...caseScope(id, actor.role, actor.id), status: { $in: ["in_progress", "escalated"] } };
      update = { $set: { status: action === "resolve" ? "resolved" : "escalated" }, $push: { events: event } };
    } else if (action === "release" && actor.role === "admin") {
      filter = { _id: id, status: { $in: ["in_progress", "escalated"] } };
      update = { $set: { status: "open", assignedTo: null }, $push: { events: event } };
    } else throw new SupportError(400, "Invalid action");
    const ticket = await SupportCase.findOneAndUpdate(filter, update, { returnDocument: 'after' }).lean();
    if (!ticket) throw new SupportError(409, "Request changed or is no longer available.");
    await notifySupportChanged(String(ticket.requester));
    return response({ ticket: conversation(ticket) });
  });
}
