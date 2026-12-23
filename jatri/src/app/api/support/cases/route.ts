import { rateLimiter } from "@/lib/rateLimit";
import SupportCase from "@/models/supportCase.model";
import Booking from "@/models/booking.model";
import { boundedText, categories, validId, ownBooking, caseSummary } from "@/lib/supportPolicy";
import { handleSupport, requireRole, response, SupportError } from "@/lib/supportServer";

export async function GET() {
  return handleSupport(async () => {
    const actor = await requireRole("user", "vendor");
    const cases = await SupportCase.find({ requester: actor.id }).sort({ updatedAt: -1 }).limit(100).lean();
    return response({ cases: cases.map(caseSummary) });
  });
}
export async function POST(req: Request) {
  return handleSupport(async () => {
    const actor = await requireRole("user", "vendor");
    if (!rateLimiter.check("support:create:"+actor.id, 5, 60000).allowed) throw new SupportError(429, "Too many requests. Try again in a minute.");
    const body = await req.json();
    const { category, bookingId } = body;
    const subject = boundedText(body.subject, 120);
    const text = boundedText(body.text, 2000);
    if (!subject || !text || !categories.includes(category)) throw new SupportError(400, "Enter a category, subject and message.");
    if (bookingId && (!validId(bookingId) || !await Booking.exists(ownBooking(bookingId, actor.id)))) throw new SupportError(404, "Ride not found");
    if (await SupportCase.countDocuments({ requester: actor.id, status: { $ne: "resolved" } }) >= 20) throw new SupportError(429, "Please follow up on an existing request.");
    const ticket = await SupportCase.create({ requester: actor.id, requesterRole: actor.role, category, subject, ...(bookingId ? { booking: bookingId } : {}),
      messages: [{ author: actor.id, side: "requester", text }], events: [{ actor: actor.id, action: "created" }] });
    return response({ ticket: caseSummary(ticket) }, 201);
  });
}
