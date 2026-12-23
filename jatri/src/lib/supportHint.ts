// An opaque, best-effort hint. The authenticated API remains authoritative.
// Never include a case ID, booking ID, transcript, or customer information.
export async function notifySupportChanged(userId: string) {
  const base = process.env.SOCKET_SERVER_URL || process.env.NEXT_PUBLIC_SOCKET_SERVER;
  const secret = process.env.SOCKET_INTERNAL_SECRET || process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET;
  if (!base || !secret) return;
  try {
    await fetch(base.replace(/\/$/, "") + "/emit", {
      method: "POST", headers: { "Content-Type": "application/json", "x-socket-secret": secret },
      body: JSON.stringify({ userId, event: "support-requests-updated", data: { changed: true } }),
      signal: AbortSignal.timeout(750),
    });
  } catch { /* Cases are durable; visible refresh reconciles missed hints. */ }
}
