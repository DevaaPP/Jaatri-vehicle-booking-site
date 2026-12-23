export const operationMetrics = [
  "dispatchingRides", "pickupRides", "inProgressRides",
  "onlineVendorAccounts", "pendingWithdrawals", "openSafetyIncidents",
] as const;

type Metric = typeof operationMetrics[number];

export type OperationsSnapshot = {
  capturedAt: string;
  counts: Record<Metric, number | null>;
};

/** An unavailable count must not be shown as zero or cleared silently. */
export function parseOperationsSnapshot(value: unknown): OperationsSnapshot | null {
  if (!value || typeof value !== "object") return null;
  const { counts, capturedAt } = value as Partial<OperationsSnapshot>;
  if (typeof capturedAt !== "string" || !Number.isFinite(Date.parse(capturedAt)) || !counts || typeof counts !== "object") return null;
  const normalized = Object.fromEntries(operationMetrics.map((key) => {
    const count = counts[key];
    return [key, typeof count === "number" && Number.isSafeInteger(count) && count >= 0 ? count : null];
  })) as OperationsSnapshot["counts"];
  return { capturedAt, counts: normalized };
}
