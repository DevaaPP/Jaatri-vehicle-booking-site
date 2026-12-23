"use client";

import {
  ArrowRight, CheckCircle2, RefreshCw, Truck, Users, Video,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import axios from "axios";
import AdminEarningsChart from "@/features/admin/components/AdminEarningsChart";
import StatusAreaChart from "@/features/admin/components/AdminStatusChart";
import styles from "@/features/admin/components/admin-ui.module.css";
import { consumeAdminReviewOutcome } from "@/features/admin/components/AdminChrome";
import { AdminToolLinks } from "@/features/admin/components/AdminShortcuts";
import { AdminAttention, AdminRideActivity, snapshotStatus } from "@/features/admin/components/AdminSnapshot";
import { parseOperationsSnapshot, type OperationsSnapshot } from "@/features/admin/operationsSnapshot";

type Stats = { totalVendors: number; approved: number; pending: number; rejected: number };
type Tab = "kyc" | "vendor" | "vehicle";

type QueueItem = {
  _id: string;
  name?: string;
  email?: string;
  ownerName?: string;
  ownerEmail?: string;
  vehicleType?: string;
  videoKycStatus?: string;
  videoKycRoomId?: string;
};
type Dashboard = { stats: Stats; pendingVendors: QueueItem[]; pendingVehicles: QueueItem[] };

const tabs = [
  { key: "kyc", label: "Video KYC", icon: Video },
  { key: "vendor", label: "Vendors", icon: Users },
  { key: "vehicle", label: "Vehicles", icon: Truck },
] as const;

const vendorStatKeys = ["totalVendors", "approved", "pending", "rejected"] as const;

const directory = [
  { id: "pricing-controls", title: "Pricing & promotions", description: "Set customer-facing fares and offers.", tools: ["pricing", "coupons"] },
  { id: "team-support", title: "Team & support", description: "Manage support requests and staff access.", tools: ["support", "staff"] },
  { id: "safety-audit", title: "Safety & audit", description: "Triage incidents and trace staff decisions.", tools: ["safety", "activity"] },
] as const;

export default function AdminDashboardClient() {
  const [reviewOutcome, setReviewOutcome] = useState("");
  const [dashboard, setDashboard] = useState<Dashboard | null>(null);
  const [videoReviews, setVideoReviews] = useState<QueueItem[] | null>(null);
  const [activeTab, setActiveTab] = useState<Tab>("kyc");
  const [request, setRequest] = useState(0);
  const [loading, setLoading] = useState(true);
  const [errors, setErrors] = useState({ operations: false, kyc: false });
  const [snapshot, setSnapshot] = useState<OperationsSnapshot | null>(null);
  const [snapshotError, setSnapshotError] = useState(false);
  const [snapshotLoading, setSnapshotLoading] = useState(true);

  useEffect(() => {
    const outcome = consumeAdminReviewOutcome();
    // Read the previous review's one-shot sessionStorage message only after hydration.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (outcome) setReviewOutcome(outcome);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const options = { signal: controller.signal, timeout: 8_000, headers: { "Cache-Control": "no-cache" } };
    axios.get<unknown>("/api/admin/overview", options)
      .then(({ data }) => {
        if (controller.signal.aborted) return;
        const next = parseOperationsSnapshot(data);
        if (next && Object.values(next.counts).some((count) => count !== null)) {
          setSnapshot(next);
          setSnapshotError(false);
        } else {
          setSnapshotError(true);
        }
      })
      .catch(() => { if (!controller.signal.aborted) setSnapshotError(true); })
      .finally(() => { if (!controller.signal.aborted) setSnapshotLoading(false); });
    Promise.allSettled([
      axios.get<Dashboard>("/api/admin/dashboard", options),
      axios.get<QueueItem[]>("/api/admin/vendors/video-kyc/pending", options),
    ]).then(([operations, kyc]) => {
      if (controller.signal.aborted) return;
      const snapshot = operations.status === "fulfilled" ? operations.value.data : null;
      const dashboardReady = snapshot && vendorStatKeys.every((key) => Number.isSafeInteger(snapshot.stats?.[key]) && snapshot.stats[key] >= 0)
        && Array.isArray(snapshot.pendingVendors) && Array.isArray(snapshot.pendingVehicles);
      const video = kyc.status === "fulfilled" ? kyc.value.data : null;
      const videoReady = Array.isArray(video);
      if (dashboardReady) setDashboard(snapshot);
      if (videoReady) setVideoReviews(video);
      setErrors({ operations: !dashboardReady, kyc: !videoReady });
      setLoading(false);
    });
    return () => controller.abort();
  }, [request]);

  const queues = {
    kyc: videoReviews,
    vendor: dashboard?.pendingVendors ?? null,
    vehicle: dashboard?.pendingVehicles ?? null,
  };
  const activeQueue = queues[activeTab];
  const activeError = activeTab === "kyc" ? errors.kyc : errors.operations;

  function refresh() {
    if (loading || snapshotLoading) return;
    setLoading(true);
    setSnapshotLoading(true);
    setRequest((n) => n + 1);
  }

  return (
    <main id="admin-content" tabIndex={-1} className={styles.content}>
      <header className={styles.deskMasthead}>
        <div className={styles.intro}>
          <p className={styles.eyebrow}>Admin workspace</p>
          <h1 id="admin-page-title" className={styles.title}>Operations dashboard</h1>
          <p className={styles.introText}>Review what needs attention, see how rides are moving and manage Jaatri.</p>
        </div>
        <div className={styles.snapshotControls}>
          <button type="button" className={styles.button} onClick={refresh} aria-disabled={loading || snapshotLoading}>
            <RefreshCw size={15} aria-hidden="true" /> {loading || snapshotLoading ? "Refreshing…" : "Refresh dashboard"}
          </button>
          <p className={styles.secondary} role="status">{snapshotStatus({ snapshot, loading: snapshotLoading, stale: snapshotError })}</p>
        </div>
      </header>

      <div role="status" className={reviewOutcome ? styles.completion : "sr-only"}>
        {reviewOutcome && <><strong>{reviewOutcome}</strong> Choose another application in the verification queues.</>}
      </div>

      <AdminAttention snapshot={snapshot} loading={snapshotLoading} stale={snapshotError}
        queueCount={queues.kyc && queues.vendor && queues.vehicle ? queues.kyc.length + queues.vendor.length + queues.vehicle.length : null}
        queueLoading={loading} queueStale={errors.operations || errors.kyc} />

      <AdminRideActivity snapshot={snapshot} loading={snapshotLoading} stale={snapshotError} />
      <section aria-labelledby="reviews-title" id="verification" tabIndex={-1} className={styles.anchorSection}>
        <div className={styles.sectionTop}>
          <div>
            <h2 className={styles.sectionTitle} id="reviews-title">Verification queues</h2>
            <p className={styles.secondary}>Review vendor, vehicle and video KYC applications.</p>
          </div>
          <Link href="/admin/students" className={styles.button}>Student reviews <ArrowRight size={14} aria-hidden="true" /></Link>
        </div>
        <div className={styles.panel}>
          <div className={styles.tabList} role="group" aria-label="Review categories">
            {tabs.map(({ key, label, icon: Icon }) => (
              <button key={key} type="button" aria-pressed={activeTab === key} aria-label={label}
                aria-describedby={queues[key] ? `admin-queue-count-${key}` : undefined}
                onClick={() => setActiveTab(key)} className={styles.tab}>
                <span className={styles.tabIcon}><Icon size={16} aria-hidden="true" /></span>
                <span>{label}</span>
                {queues[key] && <span className={styles.tabCount}>{queues[key].length}</span>}
                {queues[key] && <span className="sr-only" id={`admin-queue-count-${key}`}>{queues[key].length} pending</span>}
              </button>
            ))}
          </div>

          {activeError && !loading && <div className={styles.notice} role="status">
            <strong>Couldn’t refresh {queueTitles[activeTab].toLowerCase()}.</strong>
            <span>{activeQueue ? "Showing the last loaded data." : "Select Refresh dashboard to try again."}</span>
          </div>}
          <span className="sr-only" role="status">
            {loading ? "Refreshing the review queues…" : activeQueue ? `${queueTitles[activeTab]}: ${activeQueue.length} pending` : ""}
          </span>
          {!activeQueue && loading && <p className={styles.notice}>Loading the review queues…</p>}
          {activeQueue && <Queue key={activeTab} items={activeQueue} type={activeTab} />}
        </div>
      </section>

      <section aria-labelledby="vendors-summary-title">
        <div className={styles.sectionTop}>
          <div>
            <h2 className={styles.sectionTitle} id="vendors-summary-title">Vendor onboarding</h2>
            <p className={styles.secondary}>{errors.operations && dashboard ? "Showing the last loaded vendor data." : "Approval status across vendor accounts."}</p>
          </div>
        </div>
        <StatusAreaChart stats={dashboard?.stats ?? null} loading={loading} />
      </section>

      <section aria-labelledby="payments-title" id="payments" tabIndex={-1} className={styles.anchorSection}>
        <div className={styles.sectionTop}>
          <div>
            <h2 className={styles.sectionTitle} id="payments-title">Payments &amp; payouts</h2>
            <p className={styles.secondary}>Track recorded earnings and review withdrawal requests separately.</p>
          </div>
        </div>
        <div className={styles.chartGrid}>
          <AdminEarningsChart />
          <AdminToolLinks tools={["withdrawals"]} />
        </div>
      </section>

      <div className={styles.directory}>
        {directory.map(({ id, title, description, tools }) => (
          <section key={id} id={id} tabIndex={-1} className={styles.anchorSection} aria-labelledby={`${id}-title`}>
            <div className={styles.sectionTop}>
              <div>
                <h2 className={styles.sectionTitle} id={`${id}-title`}>{title}</h2>
                <p className={styles.secondary}>{description}</p>
              </div>
            </div>
            <AdminToolLinks tools={tools} />
          </section>
        ))}
      </div>
    </main>
  );
}

const queueTitles = { kyc: "Video verification", vendor: "Vendor applications", vehicle: "Vehicle reviews" };
const kycStates: Record<string, string> = { pending: "Pending", in_progress: "Call in progress", completed: "Completed", approved: "Approved" };

function Queue({ items, type }: { items: QueueItem[]; type: Tab }) {
  const router = useRouter();
  const [startingId, setStartingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  async function startKyc(id: string) {
    setStartingId(id);
    setError(null);
    try {
      const { data } = await axios.patch<{ roomId?: string }>(`/api/admin/vendors/video-kyc/start/${id}`);
      if (!data.roomId) throw new Error("No room ID");
      router.push(`/video-kyc/${data.roomId}`);
    } catch {
      setError("Couldn’t start the verification call. Try again.");
    } finally {
      setStartingId(null);
    }
  }

  return (
    <div>
      <div className={styles.queueHeading}>
        <h3 className={styles.panelTitle}>{queueTitles[type]}</h3>
        <span className={styles.secondary}>{items.length} {items.length === 1 ? "item" : "items"}</span>
      </div>
      {error && <p className={styles.notice} role="alert">{error}</p>}
      {!items.length ? (
        <p className={styles.notice}><CheckCircle2 size={17} aria-hidden="true" /><strong>No pending reviews.</strong></p>
      ) : (
        <ul className={styles.queueList}>
          {items.map((item) => {
            const name = item.name || item.ownerName || "Name unavailable";
            const email = item.email || item.ownerEmail;
            const initials = name.split(/\s+/).slice(0, 2).map((word) => Array.from(word)[0]).join("").toUpperCase();
            const href = type === "vehicle" ? `/admin/vehicles/${item._id}` : `/admin/vendors/${item._id}`;
            const activeCall = item.videoKycStatus === "in_progress";
            const status = kycStates[item.videoKycStatus ?? "pending"] || "Awaiting verification";
            return (
              <li className={styles.queueRow} key={item._id}>
                <div className={styles.queueIdentity}>
                  <span className={styles.avatar} aria-hidden="true">{initials}</span>
                  <span><strong>{name}</strong>{(email || item.vehicleType) &&
                    <small>{[email, item.vehicleType].filter(Boolean).join(" · ")}</small>}</span>
                </div>
                <div className={styles.queueActions}>
                  {type === "kyc" ? (
                    <>
                      <Link href={href} className={styles.button} aria-label={`Review details for ${name}`}>Review details</Link>
                      <span className={`${styles.status} ${activeCall ? styles.statusLive : ""}`}>{status}</span>
                      {activeCall && item.videoKycRoomId ? (
                        <Link href={`/video-kyc/${item.videoKycRoomId}`} className={styles.primary} aria-label={`Join call for ${name}`}>
                          <Video size={15} aria-hidden="true" />Join call
                        </Link>
                      ) : (
                        <button type="button" className={styles.primary} disabled={startingId !== null} aria-label={startingId === item._id ? `Starting KYC for ${name}` : `Start KYC for ${name}`} onClick={() => startKyc(item._id)}>
                          <Video size={15} aria-hidden="true" />{startingId === item._id ? "Starting…" : "Start KYC"}
                        </button>
                      )}
                    </>
                  ) : (
                    <Link href={href} aria-label={`Review ${name}`} className={styles.button}>Review<ArrowRight size={14} aria-hidden="true" /></Link>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
