import { calculateCommissionSplit } from "./commission";

/** Indian operational day, independent of the server/container timezone. */
export function driverDayBounds(now: Date) {
  const offset = 330 * 60_000;
  const shifted = new Date(now.getTime() + offset);
  const start = Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth(), shifted.getUTCDate()) - offset;
  return { start: new Date(start), end: new Date(start + 86_400_000) };
}
export function sameDriverDay(value: unknown, now: Date) {
  if (!value) return false;
  const time = new Date(value as string | number | Date).getTime();
  const { start, end } = driverDayBounds(now);
  return time >= start.getTime() && time < end.getTime();
}

type CompletedTrip = { completedAt?: Date | string | null; actualDropoffTime?: Date | string | null; partnerAmount?: number | null; fare: number };
export function driverEarningsSeries(trips: CompletedTrip[], now: Date) {
  const dayMs = 86_400_000;
  const { start, end } = driverDayBounds(now);
  const first = start.getTime() - 6 * dayMs;
  const series = Array.from({ length: 7 }, (_, index) => {
    const date = new Date(first + index * dayMs);
    return { date: date.toLocaleDateString("en-IN", { day: "2-digit", month: "short", timeZone: "Asia/Kolkata" }), earnings: 0 };
  });
  for (const trip of trips) {
    const completed = trip.completedAt ?? trip.actualDropoffTime;
    if (!completed) continue;
    const time = new Date(completed).getTime();
    if (!Number.isFinite(time) || time < first || time >= end.getTime()) continue;
    // Preserve legitimate zero shares and the existing legacy commission policy.
    const amount = trip.partnerAmount ?? calculateCommissionSplit(trip.fare).partnerAmount;
    if (Number.isFinite(amount)) series[Math.floor((time - first) / dayMs)].earnings += amount;
  }
  return series.map(row => ({ ...row, earnings: Number(row.earnings.toFixed(2)) }));
}
