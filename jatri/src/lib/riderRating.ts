/** Summary of real driver-submitted ratings for completed passenger trips. */
export type RiderRatingSummary = { average: number | null; count: number };

export function parseRiderRatingSummary(value: unknown): RiderRatingSummary | null {
  if (!value || typeof value !== "object") return null;
  const { count, average } = value as Partial<RiderRatingSummary>;
  if (!Number.isSafeInteger(count) || count! < 0) return null;
  if (count === 0) return average === null ? { average: null, count: 0 } : null;
  if (typeof average !== "number" || !Number.isFinite(average) || average < 1 || average > 5) return null;
  return { average: Math.round(average * 10) / 10, count: count! };
}
