"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useTranslation } from "@/context/LanguageContext";
import { parseCancellationReceipt, type CancellationReceipt } from "@/lib/cancellationReceipt";

const money = (amount: number) => new Intl.NumberFormat("en-IN", {
  style: "currency", currency: "INR", maximumFractionDigits: 2,
}).format(amount);

export default function CancellationReceiptCard({ bookingId, initialReceipt }: {
  bookingId: string;
  initialReceipt?: CancellationReceipt | null;
}) {
  const { t } = useTranslation();
  const [stored, setStored] = useState<{ id: string; receipt: CancellationReceipt | null } | null>(null);
  const [retry, setRetry] = useState(0);
  const receipt = initialReceipt ?? (stored?.id === bookingId ? stored.receipt : null);
  const loading = !receipt && stored?.id !== bookingId;
  useEffect(() => {
    if (initialReceipt || !bookingId) return;
    let active = true;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    void fetch(`/api/booking/${encodeURIComponent(bookingId)}/cancel?receipt=1`, {
      signal: controller.signal, cache: "no-store",
    }).then(async response => {
      const data = response.ok ? await response.json() : null;
      if (!controller.signal.aborted) setStored({ id: bookingId, receipt: parseCancellationReceipt(data?.receipt) });
    }).catch(() => {
      // On abort or a lost connection, show only unknown, never a zero receipt.
      if (active) setStored(previous => previous?.id === bookingId ? previous : { id: bookingId, receipt: null });
    }).finally(() => clearTimeout(timer));
    return () => {
      active = false;
      clearTimeout(timer);
      controller.abort();
    };
  }, [bookingId, initialReceipt, retry]);

  return (
    <section aria-label={t("cancellationReceipt.title", "Cancellation receipt")} className="w-full rounded-[12px] border border-[var(--border-default)] bg-[var(--surface-raised)] p-4 text-left">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-base font-bold text-[var(--text-primary)]">{t("cancellationReceipt.title", "Cancellation receipt")}</h2>
        <span className="text-xs text-[var(--text-secondary)]">{t("cancellationReceipt.reference", "Ride #{id}").replace("{id}", bookingId.slice(-8).toUpperCase())}</span>
      </div>
      {receipt ? (
        <div role="status" className="mt-3">
          <p className="text-xs font-semibold text-[var(--text-secondary)]">{t("cancellationReceipt.confirmed", "Settlement confirmed")}{receipt.cancellationFee === 0 ? " · " + t("cancellationReceipt.noFee", "No cancellation fee") : ""}</p>
          <dl className="mt-3 space-y-2 text-sm">
            {([
              [t("cancellationReceipt.fee", "Cancellation fee"), receipt.cancellationFee],
              [t("cancellationReceipt.deduction", "Wallet deduction"), receipt.walletDeducted],
              [t("cancellationReceipt.refund", "Refund to wallet"), receipt.refundAmount],
              [t("cancellationReceipt.outstanding", "Outstanding amount added"), receipt.outstandingAccrued],
            ] as const).map(([label, amount]) => (
              <div className="flex items-baseline justify-between gap-3" key={label}>
                <dt className="text-[var(--text-secondary)]">{label}</dt>
                <dd className="shrink-0 font-semibold tabular-nums text-[var(--text-primary)]">{money(amount)}</dd>
              </div>
            ))}
          </dl>
        </div>
      ) : (
        <div className="mt-3">
          <p role="status" className="text-sm text-[var(--text-secondary)]">{loading ? t("cancellationReceipt.checking", "Checking settlement…") : t("cancellationReceipt.unknown", "Settlement not confirmed. Check your wallet or contact support using this ride reference.")}</p>
          {!loading && <button type="button" onClick={() => { setStored(null); setRetry(value => value + 1); }} className="mt-1 min-h-[44px] text-sm font-semibold text-[var(--text-primary)] underline underline-offset-4 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--focus-ring)]">{t("cancellationReceipt.retry", "Check again")}</button>}
        </div>
      )}
      <Link href="/wallet" className="mt-2 inline-flex min-h-[44px] items-center text-sm font-semibold text-[var(--text-primary)] underline underline-offset-4 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--focus-ring)]">{t("cancellationReceipt.wallet", "View wallet")}</Link>
    </section>
  );
}
