"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import AccessibleDialog from "@/shared/components/AccessibleDialog";
import { Radar, Loader2, ChevronDown, XCircle } from "lucide-react";
import type { BookingFareQuote } from "@/lib/farePolicy";
import styles from "./driver-search.module.css";

const RouteMap = dynamic(() => import("@/features/maps/components/RouteMap"), {
  ssr: false,
  loading: () => <div className="grid h-full place-items-center bg-[var(--surface-subtle)] text-sm text-[var(--text-secondary)]">Loading route map…</div>,
});

type Point = [number, number];
interface DriverSearchRadarProps {
  phase: "submitting" | "requested" | "auto_rematching";
  countdown?: number;
  pickup: string;
  drop: string;
  pickupCoords: Point | null;
  dropCoords: Point | null;
  stops?: Array<{ address: string; lat: number; lng: number }>;
  route?: BookingFareQuote["routePreview"];
  vehicle: string;
  fare: number;
  scheduled?: boolean;
  onCancel: () => void;
  cancelling?: boolean;
  canCancel: boolean;
  bookingId: string | null;
  error?: string;
}

export default function DriverSearchRadar({
  phase, countdown, pickup, drop, pickupCoords, dropCoords, stops, route,
  vehicle, fare, scheduled, onCancel, cancelling, canCancel, bookingId, error,
}: DriverSearchRadarProps) {
  const pending = phase === "submitting";
  const heading = pending ? scheduled ? "Submitting your reservation" : "Submitting your request"
    : scheduled ? "Reservation received" : phase === "auto_rematching" ? "Looking for another driver" : "Looking for a driver";
  const description = pending ? scheduled ? "Checking your reservation. It is not confirmed yet." : "Checking your fare and nearby drivers. Your request is not confirmed yet."
    : scheduled ? "Opening your scheduled trip details…" : phase === "auto_rematching" ? "Your request is still active. We’ll update you when a driver responds."
    : "Your request is active. We’ll update you when a driver responds.";
  const start = pickupCoords;
  const end = dropCoords;
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [fee, setFee] = useState<{ state: "loading" | "unavailable" } | { state: "ready"; amount: number }>({ state: "loading" });

  useEffect(() => {
    if (!confirmOpen || !bookingId) return;
    const controller = new AbortController();
    let active = true;
    const timeout = setTimeout(() => controller.abort(), 3000);
    void fetch(`/api/booking/${encodeURIComponent(bookingId)}/cancel`, { cache: "no-store", signal: controller.signal })
      .then(async response => {
        const data = await response.json();
        if (!response.ok || !data.success || typeof data.fee !== "number" || !Number.isFinite(data.fee) || data.fee < 0) throw new Error("Fee unavailable");
        if (active) setFee({ state: "ready", amount: data.fee });
      })
      .catch(() => { if (active) setFee({ state: "unavailable" }); })
      .finally(() => clearTimeout(timeout));
    return () => { active = false; clearTimeout(timeout); controller.abort(); };
  }, [confirmOpen, bookingId]);

  function openCancellation() {
    if (!canCancel || cancelling || !bookingId) return;
    setFee({ state: "loading" });
    setConfirmOpen(true);
  }

  function confirmCancellation() {
    if (!canCancel || cancelling || fee.state === "loading") return;
    setConfirmOpen(false);
    onCancel();
  }

  return (
    <section aria-labelledby="driver-search-title" className={styles.layout}>
      {/* Same edge-to-edge route surface and rounded sheet as ride selection.
          A bounded sheet keeps the map stable when disclosure content changes. */}
      <div className={styles.map}>
        {start && end ? <RouteMap pickup={pickup} drop={drop} pickupCoords={start} dropCoords={end}
          stops={stops} readOnly lockedRoute={route} bottomPadding={24} compactRouteSummary showRouteSummary={false} />
          : <div className="grid h-full place-items-center px-4 text-center text-sm text-[var(--text-secondary)]">Trip map unavailable. Your pickup and destination are shown in the trip details.</div>}
        {start && end && (!route || route.approximate) && <span className="pointer-events-none absolute left-3 top-3 rounded-md bg-[var(--surface-raised)] px-2 py-1 text-xs font-semibold">Approximate route</span>}
      </div>

      <div className={styles.sheet}>
        <header className={styles.header}>
          <div className={styles.radar} aria-hidden="true">
            {pending ? <Loader2 size={22} className="motion-safe:animate-spin" /> : <>
              <span className={styles.ring} /><span className={styles.ring} />
              <span className={styles.core}><Radar size={23} /></span>
            </>}
          </div>
          <div className="min-w-0 flex-1">
            <h1 id="driver-search-title" className="text-[clamp(1.2rem,5vw,1.65rem)] font-semibold leading-tight tracking-[-.035em]">{heading}</h1>
            <p role="status" className="mt-1 text-sm leading-snug text-[var(--text-secondary)]">{description}</p>
            {!pending && !scheduled && phase === "requested" && countdown !== undefined && (
              <p className="mt-1.5 text-xs font-medium tabular-nums text-[var(--text-secondary)]">
                {countdown > 0 ? `Current search attempt · ${countdown}s` : "Refreshing driver availability…"}
              </p>
            )}
          </div>
        </header>

        <div className={styles.body}>
          <div className="flex items-center justify-between gap-2">
            <span className="min-w-0 truncate text-sm font-semibold">{vehicle}</span>
            <span className="shrink-0 text-sm font-semibold tabular-nums">₹{fare.toLocaleString("en-IN")}</span>
          </div>
          <details className="group">
            <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 text-sm font-semibold [&::-webkit-details-marker]:hidden focus-visible:outline-2 focus-visible:outline-[var(--focus-ring)]">
              <span className="min-w-0 flex-1 truncate">{pickup.split(",")[0]} → {drop.split(",")[0]}</span>
              <span className="sr-only">Trip details</span>
              <ChevronDown size={18} aria-hidden="true" className="shrink-0 text-[var(--text-secondary)] motion-safe:transition-transform group-open:rotate-180" />
            </summary>
            <dl className="space-y-2 pb-2 text-sm">
              <div><dt className="text-xs font-semibold text-[var(--text-secondary)]">Pickup</dt><dd className="break-words">{pickup}</dd></div>
              {stops?.map((stop, index) => <div key={index}><dt className="text-xs font-semibold text-[var(--text-secondary)]">Stop {index + 1}</dt><dd>{stop.address}</dd></div>)}
              <div><dt className="text-xs font-semibold text-[var(--text-secondary)]">Destination</dt><dd className="break-words">{drop}</dd></div>
            </dl>
          </details>
          {error && <p role="alert" className="pb-2 text-sm font-semibold text-[var(--accent-vermilion)]">{error}</p>}
        </div>

        <footer className={styles.footer}>
          <button type="button" disabled={!canCancel || cancelling} onClick={openCancellation}
            className={styles.cancel}>
            {cancelling ? <Loader2 size={18} aria-hidden="true" className="motion-safe:animate-spin" /> : <XCircle size={18} aria-hidden="true" />}
            {cancelling ? "Cancelling…" : "Cancel ride request"}
          </button>
          {!canCancel && <p className="mt-1 text-center text-xs text-[var(--text-secondary)]">Available when your request is received.</p>}
        </footer>
      </div>

      {confirmOpen && <AccessibleDialog labelledBy="cancel-search-title" onClose={() => setConfirmOpen(false)} className={styles.dialog}>
        <div className={styles.dialogContent}>
          <span className={styles.warningIcon} aria-hidden="true"><XCircle size={24} /></span>
          <h2 id="cancel-search-title" tabIndex={-1} data-dialog-heading className="text-xl font-semibold tracking-tight">Cancel your ride request?</h2>
          <p className="text-sm leading-relaxed text-[var(--text-secondary)]">This will stop looking for a driver. You can request another ride when you’re ready.</p>
          <p role="status" className="rounded-lg bg-[var(--surface-subtle)] p-3 text-sm text-[var(--text-primary)]">
            {fee.state === "loading" ? "Checking cancellation fee…"
              : fee.state === "ready" ? `Estimated cancellation fee: ₹${fee.amount.toLocaleString("en-IN")}. Charges may change if a driver accepts before cancellation completes.`
              : "We couldn’t check the fee. Cancellation charges may apply if a driver has accepted."}
          </p>
          <div className="grid gap-2 pt-1">
            <button type="button" onClick={() => setConfirmOpen(false)} className={styles.keep}>Keep searching</button>
            <button type="button" onClick={confirmCancellation} disabled={fee.state === "loading" || cancelling || !canCancel} className={styles.cancel}>Yes, cancel ride</button>
          </div>
        </div>
      </AccessibleDialog>}
    </section>
  );
}
