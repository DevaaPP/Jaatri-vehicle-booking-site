export type StaffRole = "admin" | "support";
export const categories = ["ride", "payment", "verification", "account", "other"] as const;
export const isStaff = (role: unknown): role is StaffRole => role === "admin" || role === "support";
export const isRequester = (role: unknown) => role === "user" || role === "vendor";
export const validId = (value: unknown): value is string => typeof value === "string" && /^[a-f0-9]{24}$/i.test(value);
export const validRequestId = (value: unknown): value is string => typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
export const boundedText = (value: unknown, max: number) => typeof value === "string" && value.trim().length > 0 && value.trim().length <= max ? value.trim() : null;
export const ownBooking = (id: string, requester: string) => ({ _id: id, $or: [{ user: requester }, { driver: requester }] });
export const caseScope = (id: string, role: StaffRole, actor: string) => role === "admin" ? { _id: id } : { _id: id, assignedTo: actor, status: { $in: ["in_progress", "escalated"] } };
export const caseListScope = (role: StaffRole, actor: string) => role === "admin" ? {} : { $or: [{ status: "open", assignedTo: null }, { assignedTo: actor, status: { $in: ["in_progress", "escalated"] } }] };
export function rideSummary(booking: Record<string, unknown>, category: string) {
  const keys = ["_id", "status", "paymentStatus", "fare", "createdAt", "scheduledPickupTime", "acceptedAt", "startedAt", "completedAt", "cancelledAt"];
  if (category === "ride") keys.push("pickupAddress", "dropAddress");
  return Object.fromEntries(keys.filter(key => booking[key] !== undefined).map(key => [key, booking[key]]));
}
export const caseSummaryFields = "_id subject category status requesterRole assignedTo updatedAt createdAt booking issueKey";
export function caseSummary(ticket: any) {
  return { id: String(ticket._id), subject: ticket.subject, category: ticket.category, status: ticket.status,
    requesterRole: ticket.requesterRole, assigned: !!ticket.assignedTo, linkedRide: !!ticket.booking, issueKey:ticket.issueKey, updatedAt: ticket.updatedAt, createdAt: ticket.createdAt };
}
export function conversation(ticket: any) {
  return { ...caseSummary(ticket), messages: ticket.messages.map((m: any) => ({ side: m.side, text: m.text, at: m.at })) };
}

// Only the requester's own case list may reveal the linked ride ID for resuming
// an issue; staff queue keeps the boolean and opens audited ride detail separately.
export function requesterCaseSummary(ticket: any) {
  return { ...caseSummary(ticket), linkedRideId: ticket.booking ? String(ticket.booking) : undefined };
}
