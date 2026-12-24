export interface CancellationReceipt {
  cancellationFee: number;
  walletDeducted: number;
  refundAmount: number;
  outstandingAccrued: number;
  confirmedAt: string;
}

// Unknown and partial settlements are not zero-rupee settlements.
export function parseCancellationReceipt(value: unknown): CancellationReceipt | null {
  if (!value || typeof value !== "object") return null;
  const record = value as Record<string, unknown>;
  const amounts = ["cancellationFee", "walletDeducted", "refundAmount", "outstandingAccrued"] as const;
  if (!amounts.every(key => typeof record[key] === "number" && Number.isFinite(record[key]) && (record[key] as number) >= 0)) return null;
  const date = record.confirmedAt instanceof Date ? record.confirmedAt : typeof record.confirmedAt === "string" ? new Date(record.confirmedAt) : null;
  if (!date || !Number.isFinite(date.getTime())) return null;
  return {
    cancellationFee: record.cancellationFee as number,
    walletDeducted: record.walletDeducted as number,
    refundAmount: record.refundAmount as number,
    outstandingAccrued: record.outstandingAccrued as number,
    confirmedAt: date.toISOString(),
  };
}
