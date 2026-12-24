import { useTranslation } from "@/context/LanguageContext";
import type { IFareBreakdown } from "@/lib/fareEngine";

const numeric = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);
const money = (value: number) => `${value < 0 ? "−" : ""}₹${Math.abs(value).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const percent = (value: unknown) => numeric(value) ? ` (${new Intl.NumberFormat("en-IN", { style: "percent", maximumFractionDigits: 2 }).format(value)})` : "";

export function fareBreakdownRows(b: Partial<IFareBreakdown>, couponAmount?: number, t: (key: string, fallback: string) => string = (_key, fallback) => fallback) {
  const rows: { label: string; amount: number }[] = [];
  const add = (label: string, amount: unknown) => { if (numeric(amount)) rows.push({ label, amount }); };
  const discount = (label: string, amount: unknown) => { if (numeric(amount) && amount > 0) add(label, -amount); };
  add(t("fareDetails.base", "Base fare") + (numeric(b.baseIncludedKm) ? t("fareDetails.first", " (first {value} km)").replace("{value}", String(b.baseIncludedKm)) : ""), b.baseFare);
  const billableKm = b.billableDistanceKm ?? b.distanceKm;
  add(t("fareDetails.distance", "Distance charge") + (numeric(billableKm) && numeric(b.pricePerKm) ? t("fareDetails.distanceRate", " ({km} km × ₹{rate}/km)").replace("{km}", String(billableKm)).replace("{rate}", String(b.pricePerKm)) : ""), b.distanceFare);
  add(t("fareDetails.time", "Estimated travel time") + (numeric(b.timeMinutes) && numeric(b.pricePerMinute) ? t("fareDetails.timeRate", " ({minutes} min × ₹{rate}/min)").replace("{minutes}", String(b.timeMinutes)).replace("{rate}", String(b.pricePerMinute)) : ""), b.timeFare);
  if (b.waitingCharge) add(t("fareDetails.waiting", "Waiting charge"), b.waitingCharge);
  if (b.surgeAmount) add(t("fareDetails.adjustment", "Rate adjustment") + (numeric(b.surgeMultiplier) ? ` (${b.surgeMultiplier}×)` : ""), b.surgeAmount);
  add(t("fareDetails.platform", "Platform fee") + percent(b.platformFeeRate) , b.platformFee);
  if (numeric(b.rideGst)) add(t("fareDetails.transportTax", "Transport GST") + percent(b.taxRate) , b.rideGst);
  else add(t("fareDetails.totalTax", "GST (recorded total)"), b.taxes);
  if (numeric(b.rideGst) && numeric(b.platformGst)) add(t("fareDetails.platformTax", "GST on platform fee") + percent(b.platformGstRate) , b.platformGst);
  const coupon = b.couponDiscount ?? couponAmount;
  discount(t("fareDetails.student", "Student Pass discount"), b.studentDiscount);
  discount(t("fareDetails.referral", "Referral discount"), b.referralDiscount);
  discount(t("fareDetails.promotion", "Promotion"), b.promoDiscount);
  discount(t("fareDetails.coupon", "Coupon discount"), coupon);
  const accountedDiscount = [b.studentDiscount, b.referralDiscount, b.promoDiscount, coupon]
    .reduce<number>((total, value) => total + (numeric(value) && value > 0 ? value : 0), 0);
  if (numeric(b.discount) && Math.round((b.discount - accountedDiscount) * 100) > 0) {
    discount(t("fareDetails.other", "Other recorded discount"), Math.round((b.discount - accountedDiscount) * 100) / 100);
  }
  if (b.roundingAdjustment) add(t("fareDetails.rounding", "Rounding"), b.roundingAdjustment);
  if (b.cancellationDues) add(t("fareDetails.dues", "Unsettled cancellation dues"), b.cancellationDues);
  return rows;
}

export default function FareBreakdownDetails({ breakdown, total, couponAmount, estimated = false }: {
  breakdown?: Partial<IFareBreakdown> | null;
  total: number;
  couponAmount?: number;
  estimated?: boolean;
}) {
  const { t } = useTranslation();
  if (!breakdown) return <p className="text-sm text-[var(--text-secondary)]">{t("fareDetails.missing", "Itemized fare unavailable for this request. Check your trip details for the recorded total.")}</p>;
  const rows = fareBreakdownRows(breakdown, couponAmount, t);
  const itemizedTotal = rows.reduce((sum, row) => sum + Math.round(row.amount * 100), 0);
  return (
    <div className="space-y-2 text-sm">
      {estimated && <p className="text-xs text-[var(--text-secondary)]">{t("fareDetails.estimated", "Fare uses an estimated route distance.")}</p>}
      <dl className="space-y-2">
        {rows.map(row => (
          <div key={row.label} className="flex items-baseline justify-between gap-2">
            <dt className="min-w-0 break-words text-[var(--text-secondary)]">{row.label}</dt>
            <dd className="shrink-0 font-semibold tabular-nums text-[var(--text-primary)]">{money(row.amount)}</dd>
          </div>
        ))}
        <div className="flex items-baseline justify-between gap-2 border-t border-[var(--border-default)] pt-2 font-bold text-[var(--text-primary)]">
          <dt>{t("fareDetails.total", "Total fare")}</dt><dd className="shrink-0 tabular-nums">{money(total)}</dd>
        </div>
      </dl>
      {itemizedTotal !== Math.round(total * 100) && <p className="text-xs text-[var(--text-secondary)]">{t("fareDetails.partial", "Some itemized details are unavailable in the recorded fare. The total shown is the server-provided fare.")}</p>}
    </div>
  );
}
