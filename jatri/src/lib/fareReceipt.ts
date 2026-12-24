import type { IFareBreakdown } from "./fareEngine";

export type ReceiptLine = { label: string; amount: number };
export type StoredFare = Partial<IFareBreakdown>;
const percent = (value: number) => new Intl.NumberFormat("en-IN", { style: "percent", maximumFractionDigits: 2 }).format(value);

/** Only display recorded amounts; no reconstructed tax or historical tariff. */
export function itemizedFareReceipt(b?: StoredFare): ReceiptLine[] | null {
  if (!b || b.baseIncludedKm === undefined || b.billableDistanceKm === undefined ||
      b.rideGst === undefined || b.platformGst === undefined) return null;
  const lines: ReceiptLine[] = [
    { label: `Base fare (first ${b.baseIncludedKm} km)`, amount: b.baseFare ?? 0 },
    { label: `Extra distance (${b.billableDistanceKm} km × ₹${b.pricePerKm}/km)`, amount: b.distanceFare ?? 0 },
  ];
  if (b.timeFare !== undefined) lines.push({ label: `Estimated travel time (${b.timeMinutes} min × ₹${b.pricePerMinute}/min)`, amount: b.timeFare });
  if (b.waitingCharge) lines.push({ label: "Waiting charge", amount: b.waitingCharge });
  if (b.surgeAmount) lines.push({ label: "Rate adjustment", amount: b.surgeAmount });
  lines.push(
    { label: `Platform fee (${percent(b.platformFeeRate ?? 0.05)})`, amount: b.platformFee ?? 0 },
    { label: `Transport GST (${percent(b.taxRate ?? 0.05)})`, amount: b.rideGst },
    { label: `GST on platform fee (${percent(b.platformGstRate ?? 0.18)})`, amount: b.platformGst },
  );
  if (b.discount) lines.push({ label: "Discounts", amount: -b.discount });
  if (b.roundingAdjustment) lines.push({ label: "Rounding adjustment", amount: b.roundingAdjustment });
  if (b.cancellationDues) lines.push({ label: "Previous cancellation dues", amount: b.cancellationDues });
  return lines;
}
