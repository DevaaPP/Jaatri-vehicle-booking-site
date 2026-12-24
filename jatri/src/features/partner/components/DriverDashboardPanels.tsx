"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { ArrowRight, ChevronDown, CircleDot, Clock, IndianRupee, Loader2, Power, Navigation, Wallet, type LucideIcon } from "lucide-react";

export type DutyStatus = "loading" | "ready" | "error";
type DutyProps = {
  status: DutyStatus;
  online: boolean;
  busy: boolean;
  blocked: boolean;
  error?: string;
  awake: boolean;
  onToggle: () => void;
  onRetry: () => void;
};
export function DriverDutyPanel({ status, online, busy, blocked, error, awake, onToggle, onRetry }: DutyProps) {
  const ready = status === "ready";
  const title = !ready ? (status === "loading" ? "Checking availability…" : "Availability unknown") :
    blocked ? (online ? "Online · restricted" : "Not ready to go online") : online ? "You’re online" : "You’re offline";
  const description = !ready ? "Confirm your current duty status before changing it." :
    blocked ? "Resolve the items requiring attention before receiving new ride offers." :
    online ? "Stay available for matching ride requests." : "Go online when you’re ready to accept rides.";
  return (
    <section aria-labelledby="driver-duty-title" className="min-w-0 rounded-[20px] bg-[var(--midnight)] p-5 text-[var(--ice)] dark:bg-[var(--surface-subtle)] sm:p-6">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="flex items-center gap-2 text-xs font-semibold text-[var(--accent-mint)]">
            <span aria-hidden="true" className={`size-2.5 rounded-full ${ready && online && !blocked ? "bg-[var(--accent-mint)]" : "border-2 border-current"}`} /> Duty status
          </p>
          <h2 id="driver-duty-title" className="mt-2 text-[clamp(1.4rem,5.5vw,1.9rem)] font-bold leading-tight tracking-tight">{title}</h2>
          <p className="mt-2 max-w-[42ch] text-sm leading-relaxed text-[var(--ice)]">{description}</p>
        </div>
        <span aria-hidden="true" className="grid size-11 shrink-0 place-items-center rounded-xl bg-white/10 text-[var(--accent-mint)]"><Power size={23} /></span>
      </div>
      {ready ? (
        <button type="button" onClick={onToggle} disabled={busy || (blocked && !online)} aria-busy={busy}
          className="mt-5 flex min-h-[3.25rem] w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent-mint)] px-4 font-bold text-[var(--midnight)] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--accent-mint)] disabled:cursor-not-allowed disabled:opacity-60 motion-safe:transition-colors">
          {busy ? <Loader2 size={20} className="motion-safe:animate-spin" aria-hidden="true" /> : <Power size={20} aria-hidden="true" />}
          {busy ? "Updating status…" : online ? "Go offline" : "Go online"}
        </button>
      ) : (
        <button type="button" disabled={status === "loading"} onClick={onRetry} className="mt-5 flex min-h-[3.25rem] w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent-mint)] px-4 font-bold text-[var(--midnight)] disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--accent-mint)]">
          {status === "loading" ? <><Loader2 size={20} className="motion-safe:animate-spin" aria-hidden="true" /> Checking status…</> : "Retry status check"}
        </button>
      )}
      <p role="status" className="sr-only">{busy ? "Updating duty status." : title}</p>
      {error && <p role="alert" className="mt-3 rounded-lg bg-black/20 p-3 text-sm text-[var(--ice)]">{error}</p>}
      {ready && <button type="button" disabled={busy} onClick={onRetry} className="mt-1 inline-flex min-h-11 items-center text-sm font-medium text-[var(--ice)] underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-mint)] disabled:opacity-60">Refresh duty status</button>}
      {ready && online && awake && <p className="mt-3 text-xs text-[var(--accent-mint)]">Screen awake while on duty</p>}
      {ready && online && !blocked && <Link href="/partner/pending-requests" className="mt-2 inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-[var(--ice)] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-mint)]">View ride requests <ArrowRight size={17} aria-hidden="true" /></Link>}
    </section>
  );
}

type Summary = {
  todayEarnings?: number | null;
  todayTrips?: number | null;
  totalRatingsCount?: number | null;
  rating?: number | null;
  totalCompleted?: number | null;
};
const finite = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);
const number = (n: unknown) => finite(n) ? n.toLocaleString("en-IN") : "—";
export const rupees = (n: unknown) => finite(n) ? "₹" + n.toLocaleString("en-IN", { maximumFractionDigits: 2 }) : "—";
export function DriverShiftOverview({ summary, error }: { summary: Summary | null; error: boolean }) {
  const rated = finite(summary?.totalRatingsCount) && summary.totalRatingsCount > 0 && finite(summary?.rating);
  return (
    <section aria-labelledby="driver-shift-title" className="min-w-0 rounded-[20px] bg-[var(--surface-raised)] p-4 sm:p-6">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-3">
        <h2 id="driver-shift-title" className="text-lg font-bold tracking-tight">Today’s activity</h2>
        <Link href="/partner/wallet" className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-[var(--accent-ink)] hover:underline"><Wallet size={18} aria-hidden="true" /> Wallet <ArrowRight size={15} aria-hidden="true" /></Link>
      </div>
      {error ? <p role="status" className="mb-2 text-sm text-[var(--text-secondary)]">Couldn’t refresh activity. {summary ? "Showing the last available figures." : "Data is unavailable."}</p> : !summary && <p role="status" className="mb-2 text-sm text-[var(--text-secondary)]">Loading today’s activity…</p>}
      <dl className="grid grid-cols-2 gap-2.5">
        <div className="min-w-0 rounded-xl bg-[var(--surface)] p-3.5 sm:p-4">
          <dt className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-secondary)]"><IndianRupee size={16} aria-hidden="true" /> Driver share</dt>
          <dd className="mt-2 break-words text-[clamp(1.2rem,5vw,1.85rem)] font-bold leading-tight tabular-nums">{rupees(summary?.todayEarnings)}<span className="mt-1 block text-xs font-normal text-[var(--text-secondary)]">Completed rides · IST</span></dd>
        </div>
        <div className="min-w-0 rounded-xl bg-[var(--surface)] p-3.5 sm:p-4">
          <dt className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-secondary)]"><CircleDot size={16} aria-hidden="true" /> Completed rides</dt>
          <dd className="mt-2 break-words text-[clamp(1.2rem,5vw,1.85rem)] font-bold leading-tight tabular-nums">{number(summary?.todayTrips)}<span className="mt-1 block text-xs font-normal text-[var(--text-secondary)]">Today · IST</span></dd>
        </div>
        <div className="min-w-0 px-1 py-2.5">
          <dt className="text-xs font-medium text-[var(--text-secondary)]">Passenger rating</dt>
          <dd className="mt-1 text-sm font-bold">{rated ? `★ ${summary!.rating!.toFixed(1)} (${number(summary!.totalRatingsCount)})` : summary && finite(summary.totalRatingsCount) && summary.totalRatingsCount === 0 ? "Not rated yet" : "—"}</dd>
        </div>
        <div className="min-w-0 px-1 py-2.5">
          <dt className="text-xs font-medium text-[var(--text-secondary)]">Total completed rides</dt>
          <dd className="mt-1 text-sm font-bold tabular-nums">{number(summary?.totalCompleted)}</dd>
        </div>
      </dl>
      <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">Driver share is not your withdrawable wallet balance.</p>
    </section>
  );
}

export function DriverDisclosure({ title, description, icon: Icon, children }: { title: string; description: string; icon: LucideIcon; children: ReactNode }) {
  // Once mounted, retain the content (including unsaved preferences) on collapse.
  const [opened, setOpened] = useState(false);
  return (
    <details onToggle={event => { if (event.currentTarget.open) setOpened(true); }} className="group min-w-0 rounded-xl bg-[var(--surface-raised)]">
      <summary className="flex min-h-16 cursor-pointer list-none items-center gap-3 rounded-xl p-3.5 hover:bg-[var(--surface-subtle)] [&::-webkit-details-marker]:hidden">
        <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-[var(--surface-subtle)] text-[var(--accent-ink)]"><Icon size={22} aria-hidden="true" /></span>
        <span className="min-w-0 flex-1"><span className="block font-semibold leading-snug">{title}</span><span className="mt-0.5 block text-sm leading-snug text-[var(--text-secondary)]">{description}</span></span>
        <ChevronDown size={21} aria-hidden="true" className="shrink-0 text-[var(--text-muted)] motion-safe:transition-transform group-open:rotate-180" />
      </summary>
      {opened && <div className="min-w-0 p-3 pt-0">{children}</div>}
    </details>
  );
}

type Offer = { partnerAmount?: number | null; fare?: number | null; tripDurationMinutes?: number | null; estimatedDropoffTime?: string | null; isScheduled?: boolean; scheduledPickupTime?: string | null };
function offerTime(value: string | null | undefined, scheduled = false) {
  if (!value) return null;
  const date = new Date(value);
  if (isNaN(date.getTime())) return null;
  return date.toLocaleString("en-IN", { ...(scheduled ? { day: "numeric", month: "short" } : {}), hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });
}
export function DriverOfferFacts({ offer }: { offer: Offer }) {
  const hasShare = finite(offer.partnerAmount) && offer.partnerAmount >= 0;
  const pickup = offer.isScheduled ? offerTime(offer.scheduledPickupTime, true) : null;
  const dropoff = offerTime(offer.estimatedDropoffTime);
  return (
    <>
      <div className="rounded-2xl bg-[var(--surface-subtle)] p-4">
        <p className="text-sm font-semibold text-[var(--text-secondary)]">Estimated driver share</p>
        <p className="mt-1 text-3xl font-bold tracking-tight tabular-nums">{hasShare ? rupees(offer.partnerAmount) : "Not available"}</p>
        {finite(offer.fare) && <p className="mt-1 text-sm text-[var(--text-secondary)]">Rider fare {rupees(offer.fare)}</p>}
      </div>
      <div className="grid min-w-0 gap-2 text-sm text-[var(--text-secondary)] sm:grid-cols-2">
        <div className="flex gap-2"><Clock size={17} aria-hidden="true" className="shrink-0" /><span>Trip duration: <strong className="text-[var(--text-primary)]">{finite(offer.tripDurationMinutes) && offer.tripDurationMinutes > 0 ? `~${offer.tripDurationMinutes} min` : "Unavailable"}</strong></span></div>
        {dropoff && <div className="flex gap-2"><Navigation size={17} aria-hidden="true" className="shrink-0" /><span>Est. drop-off: <strong className="text-[var(--text-primary)]">{dropoff} IST</strong></span></div>}
        {offer.isScheduled && <p className="sm:col-span-2">Scheduled pickup: <strong className="text-[var(--text-primary)]">{pickup ? pickup + " IST" : "Unavailable"}</strong></p>}
      </div>
    </>
  );
}
