export const SUPPORT_REFRESH_WINDOW_MS = 5 * 60_000;
export const SUPPORT_REFRESH_ACTIVE_MS = 12_000;
export const SUPPORT_REFRESH_IDLE_MS = 30_000;
export const SUPPORT_HINT_MIN_INTERVAL_MS = 2_000;
export function nextSupportRefreshDelay({ visible, online, active, now, deadline, lastRefresh, hint = false }:
  { visible: boolean; online: boolean; active: boolean; now: number; deadline: number; lastRefresh: number; hint?: boolean }): number | null {
  if (!visible || !online || now >= deadline) return null;
  const interval = hint ? SUPPORT_HINT_MIN_INTERVAL_MS : active ? SUPPORT_REFRESH_ACTIVE_MS : SUPPORT_REFRESH_IDLE_MS;
  const delay = Math.max(0, lastRefresh + interval - now);
  return now + delay < deadline ? delay : null;
}
export function supportStatus(status: string) {
  switch(status) {
    case "open": return { label: "Waiting for support", description: "Your issue is in the queue. A support agent has not been assigned yet." };
    case "in_progress": return { label: "In progress", description: "A support agent is handling this request. You can leave a message here." };
    case "escalated": return { label: "Escalated", description: "Your request needs further review. You can continue this conversation." };
    case "resolved": return { label: "Resolved", description: "This conversation is closed. Choose the relevant issue if you still need help." };
    default: return { label: "Unknown status", description: "Refresh to check the latest status." };
  }
}
