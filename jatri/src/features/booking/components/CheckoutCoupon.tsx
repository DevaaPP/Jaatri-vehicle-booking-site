"use client";

import { useEffect, useState } from "react";
import { ChevronDown } from "lucide-react";
import type { FormEvent } from "react";

export type CheckoutCouponSnapshot = {
  code: string;
  title: string;
  discountAmount: number;
  originalTotal: number;
};

type Offer = Pick<CheckoutCouponSnapshot, "code" | "title"> & {
  description?: string;
  discountType: "fixed" | "percentage";
  discountValue: number;
  maximumDiscount?: number | null;
};

const money = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: 0, maximumFractionDigits: 2 });
const actionClass = "min-h-11 min-w-11 rounded-[8px] px-3 text-sm font-semibold text-[var(--text-primary)] underline underline-offset-4 aria-disabled:opacity-60 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]";

function offerValue(offer: Offer): string {
  if (offer.discountType === "fixed") return `Up to ${money.format(offer.discountValue)} off`;
  const cap = offer.maximumDiscount ? ` (max ${money.format(offer.maximumDiscount)})` : "";
  return `Up to ${offer.discountValue}% off${cap}`;
}

export function CouponSavings({ coupon, total }: { coupon: CheckoutCouponSnapshot; total: number }) {
  return (
    <div className="min-w-0 space-y-1 text-sm">
      <p className="break-words font-semibold">{coupon.title} ({coupon.code})</p>
      <p className="text-[var(--text-secondary)]">You save {money.format(coupon.discountAmount)}.</p>
      <p>
        <span className="sr-only">Fare before coupon: </span>
        <s className="text-[var(--text-secondary)]">{money.format(coupon.originalTotal)}</s>
        <span className="ml-2 font-bold">Final fare: {money.format(total)}</span>
      </p>
    </div>
  );
}

export default function CheckoutCoupon({ signedIn, coupon, total, pending, disabled, error, notice, onSignIn, onApply, onRemove }: {
  signedIn: boolean;
  coupon?: CheckoutCouponSnapshot;
  total: number;
  pending: boolean;
  disabled: boolean;
  error: string;
  notice: string;
  onSignIn: () => void;
  onApply: (code: string) => void;
  onRemove: () => void;
}) {
  const [code, setCode] = useState("");
  const [open, setOpen] = useState(false);
  const [offers, setOffers] = useState<Offer[] | null>(null);

  useEffect(() => {
    if (!open || !signedIn) return;
    const controller = new AbortController();
    void fetch("/api/coupons/available", { signal: controller.signal, cache: "no-store" })
      .then(async (response) => response.ok ? await response.json() : null)
      .then((data) => {
        if (!controller.signal.aborted) setOffers(data?.success && Array.isArray(data.offers) ? data.offers : []);
      })
      .catch(() => {
        if (!controller.signal.aborted) setOffers([]);
      });
    return () => controller.abort();
  }, [open, signedIn]);

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (disabled || pending || coupon) return;
    if (code.trim()) onApply(code.trim().toUpperCase());
  };

  return (
    <div className="space-y-2">
      {coupon && <div className="rounded-[10px] bg-[var(--surface-subtle)] p-3"><CouponSavings coupon={coupon} total={total} /></div>}
      <details className="group rounded-[10px] bg-[var(--surface-subtle)]" onToggle={(event) => setOpen(event.currentTarget.open)}>
        <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 px-3.5 py-2 text-sm font-semibold focus-visible:rounded-[10px] focus-visible:outline-2 focus-visible:outline-[var(--focus-ring)] [&::-webkit-details-marker]:hidden">
          <span>Coupons <span className="ml-1 text-xs font-normal text-[var(--text-secondary)]">{coupon ? "Applied" : "Optional"}</span></span>
          <ChevronDown size={17} className="shrink-0 group-open:rotate-180" aria-hidden="true" />
        </summary>
        <div className="space-y-3 px-3.5 pb-3.5 pt-1">
          {!signedIn ? (
            <button type="button" className={actionClass} onClick={onSignIn}>Sign in to use a coupon</button>
          ) : (
            <>
              <form className="space-y-1" onSubmit={onSubmit}>
                <label className="block text-sm font-medium" htmlFor="checkout-coupon-code">Coupon code</label>
                <div className="flex items-start gap-2">
                  <input
                    id="checkout-coupon-code"
                    value={coupon?.code ?? code}
                    onChange={(event) => setCode(event.target.value)}
                    maxLength={32}
                    autoComplete="off"
                    autoCapitalize="characters"
                    spellCheck={false}
                    aria-describedby={error ? "checkout-coupon-error" : undefined}
                    aria-invalid={Boolean(error)}
                    readOnly={Boolean(coupon) || pending || disabled}
                    className="min-h-11 min-w-0 flex-1 rounded-[10px] border border-[var(--border-interactive)] bg-[var(--surface-raised)] px-3 text-base focus-visible:outline-2 focus-visible:outline-[var(--focus-ring)]"
                  />
                  <button
                    type={coupon ? "button" : "submit"}
                    className={actionClass}
                    onClick={coupon ? () => { if (!disabled && !pending) { setCode(""); onRemove(); } } : undefined}
                    aria-disabled={disabled || pending || (!coupon && !code.trim())}
                  >
                    {coupon ? "Remove" : pending ? "Applying…" : "Apply"}
                  </button>
                </div>
              </form>
              {!coupon && !!offers?.length && (
                <div>
                  <p className="text-sm font-semibold">Offers for you</p>
                  <ul className="mt-1 divide-y divide-[var(--border-default)]">
                    {offers.map((offer) => (
                      <li className="flex items-center justify-between gap-2 py-1" key={offer.code}>
                        <div className="min-w-0 break-words">
                          <p className="text-sm font-medium">{offer.title}</p>
                          <p className="text-xs text-[var(--text-secondary)]">{offerValue(offer)}</p>
                          {offer.description && <p className="text-xs text-[var(--text-secondary)]">{offer.description}</p>}
                        </div>
                        <button
                          type="button"
                          className={actionClass}
                          disabled={disabled || pending}
                          aria-label={`Apply ${offer.title} (${offer.code})`}
                          onClick={() => { setCode(offer.code); onApply(offer.code); }}
                        >
                          Apply
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </>
          )}
        </div>
      </details>
      {error && <p id="checkout-coupon-error" role="alert" className="text-sm font-medium">{error}</p>}
      <p role="status" className="text-sm text-[var(--text-secondary)]">
        {pending ? "Checking your coupon…" : notice}
      </p>
    </div>
  );
}
