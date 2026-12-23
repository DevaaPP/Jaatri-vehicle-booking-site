import Link from "next/link";
import { ArrowRight, CircleAlert, Clock3, Route, Truck } from "lucide-react";
import { type OperationsSnapshot } from "../operationsSnapshot";
import styles from "./admin-ui.module.css";

const countFormat = new Intl.NumberFormat("en-IN");
const snapshotTime = new Intl.DateTimeFormat("en-IN", {
  timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZoneName: "short",
});

type SnapshotProps = { snapshot: OperationsSnapshot | null; loading: boolean; stale: boolean };

export function snapshotStatus({ snapshot, loading, stale }: SnapshotProps) {
  if (loading) return snapshot ? "Refreshing operational counts…" : "Loading operational counts…";
  if (!snapshot) return "Operational counts are unavailable.";
  if (stale) return "Refresh failed. Showing the last loaded operational counts.";
  if (Object.values(snapshot.counts).every((value) => value === null)) return "Operational counts are unavailable.";
  if (Object.values(snapshot.counts).some((value) => value === null)) return "Some operational counts are unavailable.";
  return "Operational counts refreshed.";
}

function Count({ value, loading }: { value: number | null; loading: boolean }) {
  return value === null
    ? <span className={styles.countPending}>{loading ? "Loading…" : "Unavailable"}</span>
    : <span className={styles.metricNumber}>{countFormat.format(value)}</span>;
}

export function AdminAttention({
  snapshot, loading, queueCount, queueLoading, queueStale,
}: SnapshotProps & { queueCount: number | null; queueLoading: boolean; queueStale: boolean }) {
  const cards = [
    { key: "safety", label: "Open safety incidents", detail: "Active or investigating", value: snapshot?.counts.openSafetyIncidents ?? null, href: "/admin/safety", Icon: CircleAlert, loading },
    { key: "verification", label: "Review queue items", detail: queueStale ? "Includes last loaded data" : "Video KYC, vendor and vehicle queues", value: queueCount, href: "#verification", Icon: Truck, loading: queueLoading },
    { key: "withdrawals", label: "Pending withdrawals", detail: "Requests still awaiting processing", value: snapshot?.counts.pendingWithdrawals ?? null, href: "/admin/withdrawals", Icon: Clock3, loading },
  ];
  return (
    <section aria-labelledby="attention-title">
      <div className={styles.sectionTop}>
        <div>
          <h2 className={styles.sectionTitle} id="attention-title">Needs attention</h2>
          <p className={styles.secondary}>Open the relevant queue to review and act.</p>
        </div>
      </div>
      <ul className={styles.attentionGrid}>
        {cards.map(({ key, label, detail, href, Icon, value, loading: valueLoading }) => (
          <li key={key}>
            <Link className={styles.attentionCard} href={href} data-urgent={key === "safety" && value !== null && value > 0 ? true : undefined}>
              <span className={styles.attentionHeader}>
                <Icon size={18} aria-hidden="true" />
                <strong>{label}</strong>
              </span>
              <span className={styles.attentionFoot}>
                <Count value={value} loading={valueLoading} />
                <ArrowRight size={18} aria-hidden="true" />
              </span>
              <small>{detail}</small>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

const tripMetrics = [
  { key: "dispatchingRides", label: "Looking for a driver", detail: "Requested, searching or being rematched" },
  { key: "pickupRides", label: "Pickup stage", detail: "Assigned, confirmed or waiting at pickup" },
  { key: "inProgressRides", label: "Rides in progress", detail: "Trips that have already started" },
  { key: "onlineVendorAccounts", label: "Vendor accounts marked online", detail: "An online flag is not a dispatch-eligibility check" },
] as const;

export function AdminRideActivity({ snapshot, loading, stale }: SnapshotProps) {
  return (
    <section aria-labelledby="rides-title" id="rides" tabIndex={-1} className={styles.anchorSection}>
      <div className={styles.sectionTop}>
        <div>
          <p className={styles.eyebrow}><Route size={14} aria-hidden="true" /> Service activity</p>
          <h2 className={styles.sectionTitle} id="rides-title">Rides &amp; driver supply</h2>
          <p className={styles.secondary}>
            {snapshot
              ? <>{stale ? "Last successful snapshot" : "Snapshot"}: <time dateTime={snapshot.capturedAt}>{snapshotTime.format(new Date(snapshot.capturedAt))}</time></>
              : "Counts reflect stored ride and vendor status, not a live feed."}
          </p>
        </div>
      </div>
      <dl className={styles.stats} aria-label="Ride and driver supply status">
        {tripMetrics.map(({ key, label, detail }) => (
          <div className={styles.stat} key={key}>
            <dt>{label}</dt>
            <dd><Count value={snapshot?.counts[key] ?? null} loading={loading} /></dd>
            <dd className={styles.metricDetail}>{detail}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
