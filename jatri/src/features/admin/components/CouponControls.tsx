"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import AdminDecisionDialog from "./AdminDecisionDialog";
import styles from "./admin-ui.module.css";

type DiscountType = "fixed" | "percentage";
type CouponStatus = "draft" | "published" | "paused";
type Coupon = {
  id: string;
  version: number;
  code: string;
  title: string;
  description?: string;
  discountType: DiscountType;
  discountValue: number;
  maximumDiscount?: number | null;
  startsAt: string;
  endsAt: string;
  status: CouponStatus;
};
type Draft = Pick<Coupon, "code" | "title" | "discountType" | "startsAt" | "endsAt"> & {
  description: string; discountValue: string; maximumDiscount: string;
};
type Decision = { coupon: Coupon; status: "published" | "paused" };
const emptyDraft: Draft = {
  code: "", title: "", description: "", discountType: "fixed",
  discountValue: "", maximumDiscount: "", startsAt: "", endsAt: "",
};
class CouponRequestError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}
const endpoint = "/api/admin/coupons";
const money = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 });
const businessTime = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" });

function inputTime(value: string) {
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) ? new Date(timestamp + 330 * 60_000).toISOString().slice(0, 16) : "";
}
function dateLabel(value: string) {
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) ? businessTime.format(timestamp) : "Not set";
}
function statusLabel(coupon: Coupon, now: number) {
  if (coupon.status === "draft") return "Draft";
  if (coupon.status === "paused") return "Paused";
  if (Date.parse(coupon.endsAt) <= now) return "Ended";
  if (Date.parse(coupon.startsAt) > now) return "Scheduled";
  return "Live";
}
function discountLabel(coupon: Coupon) {
  return coupon.discountType === "percentage"
    ? `${coupon.discountValue}% off, up to ${money.format(coupon.maximumDiscount ?? 0)}`
    : `${money.format(coupon.discountValue)} off`;
}
function fromCoupon(coupon: Coupon): Draft {
  return {
    code: coupon.code, title: coupon.title, description: coupon.description ?? "",
    discountType: coupon.discountType, discountValue: String(coupon.discountValue),
    maximumDiscount: coupon.maximumDiscount == null ? "" : String(coupon.maximumDiscount),
    startsAt: inputTime(coupon.startsAt), endsAt: inputTime(coupon.endsAt),
  };
}

async function readResponse(response: Response) {
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const reason = data?.message ?? data?.error;
    throw new CouponRequestError(typeof reason === "string" ? reason : "Couldn’t finish this action. Try again.", response.status);
  }
  return data;
}

export function CouponControls() {
  const [coupons, setCoupons] = useState<Coupon[]>([]);
  const [loading, setLoading] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [editor, setEditor] = useState<{ coupon: Coupon | null; draft: Draft } | null>(null);
  const [decision, setDecision] = useState<Decision | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [decisionError, setDecisionError] = useState("");
  const [status, setStatus] = useState("");
  const [now, setNow] = useState(0);
  const titleInput = useRef<HTMLInputElement>(null);
  const createButton = useRef<HTMLButtonElement>(null);
  const editorTrigger = useRef<string>("");

  useEffect(() => {
    const controller = new AbortController();
    fetch(endpoint, { cache: "no-store", signal: controller.signal })
      .then(readResponse)
      .then((data) => {
        if (!Array.isArray(data?.coupons)) throw new Error("Couldn’t read the coupon list.");
        if (!controller.signal.aborted) {
          setCoupons(data.coupons);
          setCursor(data.nextCursor ?? null);
          setLoaded(true);
          setNow(Date.now());
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setError("Couldn’t load coupons. Select Retry to try again.");
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [attempt]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const showEditor = editor !== null;
  useEffect(() => {
    if (showEditor) titleInput.current?.focus();
  }, [showEditor]);

  function retry() {
    setError("");
    setLoading(true);
    setAttempt((value) => value + 1);
  }

  async function loadMore() {
    if (!cursor || loadingMore) return;
    setLoadingMore(true);
    setError("");
    try {
      const data = await readResponse(await fetch(`${endpoint}?cursor=${encodeURIComponent(cursor)}`, { cache: "no-store" }));
      if (!Array.isArray(data?.coupons)) throw new Error("Couldn’t read the coupon list.");
      setCoupons((current) => {
        const known = new Set(current.map((coupon) => coupon.id));
        return [...current, ...data.coupons.filter((coupon: Coupon) => !known.has(coupon.id))];
      });
      setCursor(data.nextCursor ?? null);
      setStatus("More coupons loaded.");
    } catch {
      setError("Couldn’t load more coupons. Select Load more again to retry.");
    } finally {
      setLoadingMore(false);
    }
  }

  function openEditor(coupon: Coupon | null, trigger: HTMLButtonElement) {
    editorTrigger.current = trigger.id;
    setError("");
    setStatus("");
    setEditor({ coupon, draft: coupon ? fromCoupon(coupon) : emptyDraft });
  }

  function closeEditor() {
    setEditor(null);
    setError("");
    requestAnimationFrame(() => (document.getElementById(editorTrigger.current) ?? createButton.current)?.focus());
  }

  function updateDraft<Key extends keyof Draft>(key: Key, value: Draft[Key]) {
    setEditor((previous) => previous ? { ...previous, draft: { ...previous.draft, [key]: value } } : null);
  }

  function updateList(coupon: Coupon) {
    setCoupons((current) => current.some((item) => item.id === coupon.id)
      ? current.map((item) => item.id === coupon.id ? coupon : item)
      : [coupon, ...current]);
    setNow(Date.now());
  }

  async function saveDraft(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editor || busy) return;
    setError("");
    setStatus("");
    const { coupon, draft } = editor;
    const startsAt = new Date(`${draft.startsAt}:00+05:30`);
    const endsAt = new Date(`${draft.endsAt}:00+05:30`);
    const moneyValue = Number(draft.discountValue);
    const cap = Number(draft.maximumDiscount);
    if (!Number.isFinite(startsAt.getTime()) || !Number.isFinite(endsAt.getTime()) || endsAt <= startsAt) {
      setError("Choose an end time after the start time. Your edits are still here.");
      return;
    }
    if (draft.discountType === "percentage" && (moneyValue <= 0 || moneyValue > 100 || cap <= 0)) {
      setError("Use a percentage above 0 and at most 100, with a positive rupee cap.");
      return;
    }
    setBusy(true);
    try {
      const response = await fetch(endpoint, {
        method: coupon ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(coupon ? { id: coupon.id, version: coupon.version } : { code: draft.code.trim().toUpperCase() }),
          title: draft.title.trim(), description: draft.description.trim(),
          discountType: draft.discountType, discountValue: moneyValue,
          maximumDiscount: draft.discountType === "percentage" ? cap : null,
          startsAt: startsAt.toISOString(), endsAt: endsAt.toISOString(),
        }),
      });
      const data = await readResponse(response);
      if (!data?.coupon?.id) throw new Error("Couldn’t verify the saved coupon. Reload the coupon list before retrying.");
      updateList(data.coupon);
      closeEditor();
      setStatus(coupon ? `${data.coupon.code} updated.` : `${data.coupon.code} saved as a draft. Riders can’t use it until you publish it.`);
    } catch (failure) {
      setError(failure instanceof CouponRequestError && failure.status === 409 && coupon
        ? "This coupon changed since you opened it. Your edits are still here. Copy any changes you want to keep, then close the form and reload coupons."
        : failure instanceof Error ? failure.message : "Couldn’t save your edits. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function confirmDecision() {
    if (!decision || busy) return;
    setDecisionError("");
    setBusy(true);
    try {
      const { coupon, status: nextStatus } = decision;
      const response = await fetch(endpoint, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: coupon.id, version: coupon.version, status: nextStatus }),
      });
      const data = await readResponse(response);
      if (!data?.coupon?.id) throw new Error("Couldn’t verify the updated status. Reload the list before retrying.");
      updateList(data.coupon);
      setDecision(null);
      setStatus(`${coupon.code} ${nextStatus === "paused" ? "paused" : statusLabel(data.coupon, Date.now()) === "Scheduled" ? "scheduled" : "published"}.`);
      requestAnimationFrame(() => document.getElementById(`coupon-status-${coupon.id}`)?.focus());
    } catch (failure) {
      setDecisionError(failure instanceof CouponRequestError && failure.status === 409
        ? "This coupon changed since you opened it. Close this dialog, reload coupons, then review the latest offer."
        : failure instanceof Error ? failure.message : "Couldn’t update this coupon. Try again.");
    } finally {
      setBusy(false);
    }
  }

  const draft = editor?.draft;
  return <section className={`${styles.panel} ${styles.panelPad} ${styles.controlPanel}`} aria-labelledby="coupon-settings">
    <div className={styles.controlBar}>
      <div>
        <h2 id="coupon-settings" className={styles.panelTitle}>First-ride offers</h2>
        <p className={styles.secondary}>Create a coupon code that eligible new riders can use on their first ride. New coupons start as drafts.</p>
      </div>
      {loaded && !editor && <button type="button" id="coupon-new" ref={createButton} className={styles.primary}
        onClick={(event) => openEditor(null, event.currentTarget)}>New coupon</button>}
      {!editor && <button type="button" className={styles.button} disabled={loading || loadingMore || busy} onClick={retry}>
        {loaded ? "Reload coupons" : loading ? "Loading…" : "Retry"}
      </button>}
    </div>
    <p role="status" className={loading || status ? styles.couponMessage : "sr-only"}>
      {loading ? "Loading coupons…" : status}
    </p>
    {!editor && <p role="alert" className={error ? styles.couponMessage : "sr-only"}>{error}</p>}

    {editor && draft && <form onSubmit={saveDraft} aria-labelledby="coupon-form-heading" className={`${styles.controlRow} ${styles.couponForm}`}>
      <div>
        <h3 id="coupon-form-heading">{editor.coupon ? `Edit ${editor.coupon.code}` : "New coupon draft"}</h3>
        <p className={styles.secondary} id="coupon-time-hint">Enter the start and end times in India Standard Time (IST). All fields are required except the description.</p>
      </div>
      <fieldset className={styles.couponFields} disabled={busy}>
        <legend className="sr-only">Coupon details</legend>
        <label>Offer title
          <input ref={titleInput} className={styles.field} required maxLength={80} value={draft.title} onChange={(event) => updateDraft("title", event.currentTarget.value)} />
        </label>
        <label>Coupon code
          <input className={styles.field} required minLength={3} maxLength={32} pattern={"[A-Za-z0-9][A-Za-z0-9\\-]{2,31}"} disabled={Boolean(editor.coupon)}
            autoComplete="off" autoCapitalize="characters" spellCheck={false}
            aria-describedby="coupon-code-hint"
            value={draft.code} onChange={(event) => updateDraft("code", event.currentTarget.value.toUpperCase())} />
          <small className={styles.secondary} id="coupon-code-hint">{editor.coupon ? "A saved code can’t be changed." : "3–32 letters, numbers or hyphens. Start with a letter or number."}</small>
        </label>
        <label className={styles.couponWide}>Description (optional)
          <textarea className={styles.field} maxLength={240} rows={2} value={draft.description} onChange={(event) => updateDraft("description", event.currentTarget.value)} />
        </label>
        <label>Discount type
          <select className={styles.field} value={draft.discountType} onChange={(event) => updateDraft("discountType", event.currentTarget.value as DiscountType)}>
            <option value="fixed">Fixed amount</option>
            <option value="percentage">Percentage with a cap</option>
          </select>
        </label>
        <label>{draft.discountType === "percentage" ? "Percentage off (%)" : "Amount off (₹)"}
          <input className={styles.field} type="number" min="0.01" step="0.01" max={draft.discountType === "percentage" ? 100 : 10000} required
            value={draft.discountValue} onChange={(event) => updateDraft("discountValue", event.currentTarget.value)} />
        </label>
        {draft.discountType === "percentage" && <label>Maximum discount (₹)
          <input className={styles.field} type="number" min="0.01" step="0.01" max="10000" required value={draft.maximumDiscount}
            onChange={(event) => updateDraft("maximumDiscount", event.currentTarget.value)} />
        </label>}
        <label>Starts (IST)
          <input className={styles.field} type="datetime-local" required aria-describedby="coupon-time-hint" value={draft.startsAt}
            onChange={(event) => updateDraft("startsAt", event.currentTarget.value)} />
        </label>
        <label>Ends (IST)
          <input className={styles.field} type="datetime-local" required aria-describedby="coupon-time-hint" value={draft.endsAt}
            onChange={(event) => updateDraft("endsAt", event.currentTarget.value)} />
        </label>
      </fieldset>
      <p role="alert" className={error ? styles.couponMessage : "sr-only"}>{error}</p>
      <div className={styles.actionRow}>
        <button className={styles.primary} type="submit" disabled={busy} aria-busy={busy}>{busy ? "Saving…" : editor.coupon ? "Save changes" : "Save draft"}</button>
        <button type="button" className={styles.button} disabled={busy} onClick={closeEditor}>Cancel</button>
      </div>
    </form>}

    {loaded && !coupons.length && !editor && <p className={styles.secondary}>No coupons yet. Select New coupon to create your first offer.</p>}
    {Boolean(coupons.length) && <ul className={styles.couponList} aria-label="Saved coupons">
      {coupons.map((coupon) => <li key={coupon.id} className={styles.controlRow}>
        <div className={styles.controlBar}>
          <h3>{coupon.title}</h3>
          <span className={styles.couponState} tabIndex={-1} id={`coupon-status-${coupon.id}`}>{statusLabel(coupon, now)}</span>
        </div>
        <p><strong>{coupon.code}</strong> · {discountLabel(coupon)}</p>
        {coupon.description && <p className={styles.secondary}>{coupon.description}</p>}
        <dl><dt>Starts (IST)</dt><dd>{dateLabel(coupon.startsAt)}</dd><dt>Ends (IST)</dt><dd>{dateLabel(coupon.endsAt)}</dd></dl>
        {!editor && <div className={styles.actionRow}>
          {coupon.status === "draft" && <button type="button" className={styles.button} id={`coupon-edit-${coupon.id}`} aria-label={`Edit ${coupon.code}`}
            onClick={(event) => openEditor(coupon, event.currentTarget)}>Edit</button>}
          {coupon.status === "published" && statusLabel(coupon, now) !== "Ended" && <button type="button" className={styles.button} aria-label={`Pause ${coupon.code}`}
            onClick={() => { setDecisionError(""); setStatus(""); setDecision({ coupon, status: "paused" }); }}>Pause</button>}
          {coupon.status !== "published" && Date.parse(coupon.endsAt) > now && <button type="button" className={styles.primary} aria-label={`Publish ${coupon.code}`}
            onClick={() => { setDecisionError(""); setStatus(""); setDecision({ coupon, status: "published" }); }}>Publish</button>}
        </div>}
      </li>)}
    </ul>}
    {cursor && !editor && <div>
      <button type="button" className={styles.button} disabled={loadingMore || loading || busy}
        onClick={() => void loadMore()}>{loadingMore ? "Loading more…" : "Load more"}</button>
    </div>}
    <AdminDecisionDialog open={decision !== null} title={decision ? `${decision.status === "published" ? "Publish" : "Pause"} ${decision.coupon.code}?` : "Confirm coupon status"}
      description={decision?.status === "published"
        ? "Eligible new riders will be able to use this code during its offer window."
        : "New riders will no longer be able to apply this code while it is paused."}
      loading={busy && decision !== null} error={decisionError} confirmLabel={decision?.status === "published" ? "Publish coupon" : "Pause coupon"}
      onClose={() => { setDecision(null); setDecisionError(""); }} onConfirm={() => void confirmDecision()}>
      {decision?.status === "published" && <p>{discountLabel(decision.coupon)}. {dateLabel(decision.coupon.startsAt)} to {dateLabel(decision.coupon.endsAt)} IST.</p>}
    </AdminDecisionDialog>
  </section>;
}
