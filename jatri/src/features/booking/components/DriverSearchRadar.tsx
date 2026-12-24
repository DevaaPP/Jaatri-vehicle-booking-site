"use client";

import dynamic from "next/dynamic";
import { Radar, Loader2 } from "lucide-react";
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
  error?: string;
}

export default function DriverSearchRadar({
  phase, countdown, pickup, drop, pickupCoords, dropCoords, stops, route,
  vehicle, fare, scheduled, onCancel, cancelling, canCancel, error,
}: DriverSearchRadarProps) {
  const pending = phase === "submitting";
  const heading = pending ? scheduled ? "Submitting your reservation" : "Submitting your request"
    : scheduled ? "Reservation received" : phase === "auto_rematching" ? "Looking for another driver" : "Looking for a driver";
  const description = pending ? scheduled ? "Checking your reservation. It is not confirmed yet." : "Checking your fare and nearby drivers. Your request is not confirmed yet."
    : scheduled ? "Opening your scheduled trip details…" : phase === "auto_rematching" ? "Your request is still active. We’ll update you when a driver responds."
    : "Your request is active. We’ll update you when a driver responds.";
  const start = pickupCoords;
  const end = dropCoords;

  return (
    <section aria-labelledby="driver-search-title" className="mx-auto w-full max-w-xl space-y-3">
      <header className="flex items-center gap-3 px-1 py-2">
        <div className={styles.radar} aria-hidden="true">
          {pending ? <Loader2 size={23} className="motion-safe:animate-spin" /> : <>
            <span className={styles.ring} /><span className={styles.ring} />
            <span className={styles.core}><Radar size={23} /></span>
          </>}
        </div>
        <div className="min-w-0 flex-1">
          <h1 id="driver-search-title" className="text-xl font-bold tracking-tight sm:text-2xl">{heading}</h1>
          <p role="status" className="mt-1 text-sm text-[var(--text-secondary)]">{description}</p>
          {!pending && !scheduled && phase === "requested" && countdown !== undefined && (
            <p className="mt-1.5 text-xs font-semibold tabular-nums text-[var(--text-secondary)]">
              {countdown > 0 ? `Current search attempt · ${countdown}s` : "Refreshing driver availability…"}
            </p>
          )}
        </div>
      </header>
      <div className="relative h-[clamp(230px,40dvh,440px)] overflow-hidden rounded-[18px] border border-[var(--border-default)] bg-[var(--surface-subtle)]">
        {start && end ? <RouteMap pickup={pickup} drop={drop} pickupCoords={start} dropCoords={end}
          stops={stops} readOnly lockedRoute={route} bottomPadding={0} showRouteSummary={false} />
          : <div className="grid h-full place-items-center px-4 text-center text-sm text-[var(--text-secondary)]">Trip map unavailable. Your pickup and destination are shown below.</div>}
        {start && end && (!route || route.approximate) && <span className="pointer-events-none absolute left-3 top-3 rounded-md bg-[var(--surface-raised)] px-2 py-1 text-xs font-semibold">Approximate route</span>}
      </div>
      <div className="space-y-3 rounded-[18px] border border-[var(--border-default)] bg-[var(--surface-raised)] p-4">
        <div className="flex items-center justify-between gap-2">
          <span className="min-w-0 truncate text-sm font-semibold">{vehicle}</span>
          <span className="shrink-0 text-sm font-semibold tabular-nums">₹{fare.toLocaleString("en-IN")}</span>
        </div>
        <details className="border-t border-[var(--border-default)] pt-2">
          <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-2 text-sm font-semibold">
            <span className="min-w-0 truncate">{pickup.split(",")[0]} → {drop.split(",")[0]}</span>
            <span className="shrink-0 text-xs text-[var(--text-secondary)]">Trip details</span>
          </summary>
          <dl className="space-y-2 pb-2 text-sm">
            <div><dt className="text-xs font-semibold text-[var(--text-secondary)]">Pickup</dt><dd className="break-words">{pickup}</dd></div>
            {stops?.map((stop, index) => <div key={index}><dt className="text-xs font-semibold text-[var(--text-secondary)]">Stop {index + 1}</dt><dd>{stop.address}</dd></div>)}
            <div><dt className="text-xs font-semibold text-[var(--text-secondary)]">Destination</dt><dd className="break-words">{drop}</dd></div>
          </dl>
        </details>
        {error && <p role="alert" className="text-sm font-semibold text-[var(--accent-vermilion)]">{error}</p>}
        <button type="button" disabled={!canCancel || cancelling} onClick={onCancel}
          className="min-h-12 w-full rounded-xl border border-[var(--border-interactive)] px-4 py-3 text-sm font-semibold text-[var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-55">
          {cancelling ? "Cancelling…" : "Cancel request"}
        </button>
        {!canCancel && <p className="text-center text-xs text-[var(--text-secondary)]">Cancellation is available once the server acknowledges your request.</p>}
      </div>
    </section>
  );
}
