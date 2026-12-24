"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { useTranslation } from "@/context/LanguageContext";
import AccessibleDialog from "@/shared/components/AccessibleDialog";
import { Radar, Loader2, ChevronDown, XCircle } from "lucide-react";
import type { BookingFareQuote } from "@/lib/farePolicy";
import type { IFareBreakdown } from "@/lib/fareEngine";
import FareBreakdownDetails from "./FareBreakdownDetails";
import styles from "./driver-search.module.css";

const RouteMap = dynamic(() => import("@/features/maps/components/RouteMap"), {
  ssr: false,
  loading: function MapLoading() { const { t } = useTranslation(); return <div className="grid h-full place-items-center bg-[var(--surface-subtle)] text-sm text-[var(--text-secondary)]">{t("rideSearch.loadingMap", "Loading route map…")}</div>; },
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
  breakdown?: Partial<IFareBreakdown> | null;
  couponAmount?: number;
  durationMinutes?: number;
  distanceKm?: number;
  estimatedRoute?: boolean;
  scheduled?: boolean;
  onCancel: () => void;
  cancelling?: boolean;
  canCancel: boolean;
  bookingId: string | null;
  error?: string;
}

export default function DriverSearchRadar({
  phase, countdown, pickup, drop, pickupCoords, dropCoords, stops, route,
  vehicle, fare, breakdown, couponAmount, durationMinutes, distanceKm, estimatedRoute, scheduled, onCancel, cancelling, canCancel, bookingId, error,
}: DriverSearchRadarProps) {
  const { t } = useTranslation();
  const pending = phase === "submitting";
  const heading = pending ? scheduled ? t("rideSearch.submittingReservation", "Getting your reservation ready") : t("rideSearch.submitting", "Getting your ride ready")
    : scheduled ? t("rideSearch.reservationReceived", "Reservation received") : phase === "auto_rematching" ? t("rideSearch.rematching", "Finding another driver") : t("rideSearch.looking", "Finding your driver");
  const description = pending ? scheduled ? t("rideSearch.checkingReservation", "Checking your reservation. It is not confirmed yet.") : t("rideSearch.checking", "We’re checking your fare and nearby drivers. Your request isn’t confirmed yet.")
    : scheduled ? t("rideSearch.openingReservation", "Opening your scheduled trip details…") : phase === "auto_rematching" ? t("rideSearch.rematchActive", "We’re still looking. We’ll let you know when another driver accepts.")
    : t("rideSearch.active", "Your request is in. We’ll let you know when a driver accepts.");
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
          : <div className="grid h-full place-items-center px-4 text-center text-sm text-[var(--text-secondary)]">{t("rideSearch.noMap", "Trip map unavailable. Your pickup and destination are shown in the trip details.")}</div>}
        {start && end && (!route || route.approximate) && <span className="pointer-events-none absolute left-3 top-3 rounded-md bg-[var(--surface-raised)] px-2 py-1 text-xs font-semibold">{t("rideSearch.approxRoute", "Approximate route")}</span>}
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
                {countdown > 0 ? t("rideSearch.attempt", "Search in progress · {seconds}s").replace("{seconds}", String(countdown)) : t("rideSearch.refreshing", "Refreshing driver availability…")}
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
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">{t("rideSearch.details", "Trip & fare details")}</span>
                <span className="block truncate text-xs font-normal text-[var(--text-secondary)]">{pickup.split(",")[0]} → {drop.split(",")[0]}</span>
              </span>
              <ChevronDown size={18} aria-hidden="true" className="shrink-0 text-[var(--text-secondary)] motion-safe:transition-transform group-open:rotate-180" />
            </summary>
            <dl className="space-y-2 pb-2 text-sm">
              <div><dt className="text-xs font-semibold text-[var(--text-secondary)]">{t("rideSearch.pickup", "Pickup")}</dt><dd className="break-words">{pickup}</dd></div>
              {stops?.map((stop, index) => <div key={index}><dt className="text-xs font-semibold text-[var(--text-secondary)]">{t("rideSearch.stop", "Stop {number}").replace("{number}", String(index + 1))}</dt><dd>{stop.address}</dd></div>)}
              <div><dt className="text-xs font-semibold text-[var(--text-secondary)]">{t("rideSearch.destination", "Destination")}</dt><dd className="break-words">{drop}</dd></div>
            </dl>
            <div className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-sm text-[var(--text-secondary)]">
              <span>{t("rideSearch.distance", "Distance")}: <strong className="text-[var(--text-primary)]">{(breakdown?.distanceKm ?? distanceKm) != null && (breakdown?.distanceKm ?? distanceKm)! > 0 ? t("rideSearch.km", "{value} km").replace("{value}", String(breakdown?.distanceKm ?? distanceKm)) : t("rideSearch.unavailable", "Unavailable")}</strong></span>
              <span>{t("rideSearch.duration", "Estimated travel time")}: <strong className="text-[var(--text-primary)]">{(breakdown?.timeMinutes ?? durationMinutes) != null && (breakdown?.timeMinutes ?? durationMinutes)! > 0 ? t("rideSearch.min", "{value} min").replace("{value}", String(breakdown?.timeMinutes ?? durationMinutes)) : t("rideSearch.unavailable", "Unavailable")}</strong></span>
            </div>
            <div className="border-t border-[var(--border-default)] py-3">
              <h2 className="mb-2 text-sm font-semibold">{t("fareDetails.heading", "Fare breakdown")}</h2>
              <p className="mb-3 text-xs text-[var(--text-secondary)]">{pending ? t("rideSearch.quoted", "Quoted total, not yet accepted by the server.") : t("rideSearch.recorded", "Fare recorded when this request was received.")}</p>
              <FareBreakdownDetails breakdown={breakdown} total={fare} couponAmount={couponAmount} estimated={estimatedRoute} />
            </div>
          </details>
          {error && <p role="alert" className="pb-2 text-sm font-semibold text-[var(--accent-vermilion)]">{error}</p>}
        </div>

        <footer className={styles.footer}>
          <button type="button" disabled={!canCancel || cancelling} onClick={openCancellation}
            className={styles.cancel}>
            {cancelling ? <Loader2 size={18} aria-hidden="true" className="motion-safe:animate-spin" /> : <XCircle size={18} aria-hidden="true" />}
            {cancelling ? t("rideSearch.cancelling", "Cancelling…") : t("rideSearch.cancel", "Cancel ride request")}
          </button>
          {!canCancel && <p className="mt-1 text-center text-xs text-[var(--text-secondary)]">{t("rideSearch.whenReceived", "You can cancel once we receive your request.")}</p>}
        </footer>
      </div>

      {confirmOpen && <AccessibleDialog labelledBy="cancel-search-title" onClose={() => setConfirmOpen(false)} className={styles.dialog}>
        <div className={styles.dialogContent}>
          <span className={styles.warningIcon} aria-hidden="true"><XCircle size={24} /></span>
          <h2 id="cancel-search-title" tabIndex={-1} data-dialog-heading className="text-xl font-semibold tracking-tight">{t("rideSearch.cancelTitle", "Cancel your ride request?")}</h2>
          <p className="text-sm leading-relaxed text-[var(--text-secondary)]">{t("rideSearch.cancelDescription", "This will stop looking for a driver. You can request another ride when you’re ready.")}</p>
          <p role="status" className="rounded-lg bg-[var(--surface-subtle)] p-3 text-sm text-[var(--text-primary)]">
            {fee.state === "loading" ? t("rideSearch.checkFee", "Checking cancellation fee…")
              : fee.state === "ready" ? t("rideSearch.feeEstimate", "Estimated cancellation fee: {amount}. Charges may change if a driver accepts before cancellation completes.").replace("{amount}", `₹${fee.amount.toLocaleString("en-IN")}`)
              : t("rideSearch.feeUnknown", "We couldn’t check the fee. Cancellation charges may apply if a driver has accepted.")}
          </p>
          <div className="grid gap-2 pt-1">
            <button type="button" onClick={() => setConfirmOpen(false)} className={styles.keep}>{t("rideSearch.keep", "Keep searching")}</button>
            <button type="button" onClick={confirmCancellation} disabled={fee.state === "loading" || cancelling || !canCancel} className={styles.cancel}>{t("rideSearch.confirmCancel", "Yes, cancel ride")}</button>
          </div>
        </div>
      </AccessibleDialog>}
    </section>
  );
}
