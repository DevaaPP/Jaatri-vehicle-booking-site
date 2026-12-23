"use client";
export const button = "inline-flex min-h-11 items-center justify-center rounded-lg bg-[var(--action-bg)] px-4 py-2 text-[var(--action-fg)] font-semibold disabled:opacity-50";
export const secondary = "inline-flex min-h-11 items-center justify-center rounded-lg border border-[var(--border-default)] px-4 py-2 disabled:opacity-50";
export const field = "w-full min-h-11 rounded-lg border border-[var(--border-default)] bg-[var(--background)] px-3 py-2 text-[var(--text-primary)]";
export const panel = "rounded-xl border border-[var(--border-default)] bg-[var(--surface-raised)] p-4";
export type CaseSummary = { id: string; subject: string; category: string; status: string; requesterRole: string; assigned: boolean; linkedRide?: boolean; linkedRideId?: string; issueKey?: string; updatedAt: string; createdAt: string };
export type Ticket = CaseSummary & { messages: {side: string; text: string; at: string}[] };
export class RequestError extends Error {
  constructor(public status: number, message: string) { super(message); }
}
export async function request(path: string, method = "GET", body?: object, signal?: AbortSignal) {
  const res = await fetch(path, { signal, method, cache: "no-store", ...(body ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new RequestError(res.status, data.error || "Unable to complete request.");
  return data;
}
export function Transcript({ ticket }: { ticket: Ticket }) {
  return <ol className="space-y-3" aria-label="Conversation">{ticket.messages.map((m, i) => <li key={i} className={panel}><div className="text-sm font-semibold">{m.side === "staff" ? "Jaatri support" : "Requester"} · <time dateTime={m.at}>{new Date(m.at).toLocaleString("en-IN")}</time></div><p className="mt-2 whitespace-pre-wrap break-words">{m.text}</p></li>)}</ol>;
}
