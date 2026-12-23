"use client";

import { FormEvent, useEffect, useId, useRef, useState } from "react";
import { ArrowLeft, CheckCircle2, Circle, Eye, EyeOff, Lock, Mail } from "lucide-react";
import { passwordPolicy } from "@/lib/passwordPolicy";
import { RESET_COOLDOWN_SECONDS, RESET_REQUEST_MESSAGE } from "@/lib/passwordReset";
import styles from "./auth-dialog.module.css";

export default function PasswordResetForm({ initialEmail, onReturn }: { initialEmail: string; onReturn: (email: string) => void }) {
  const [step, setStep] = useState<"request" | "confirm" | "done">("request");
  const [email, setEmail] = useState(initialEmail);
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [visible, setVisible] = useState(false);
  const [challengeId, setChallengeId] = useState("");
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const [error, setError] = useState("");
  const [countdown, setCountdown] = useState(0);
  const inputId = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const policy = passwordPolicy(password);

  useEffect(() => { heading.current?.focus({ preventScroll: true }); }, [step]);
  useEffect(() => {
    if (countdown <= 0) return;
    const timer = setTimeout(() => setCountdown((value) => Math.max(0, value - 1)), 1000);
    return () => clearTimeout(timer);
  }, [countdown]);

  async function requestCode(event?: FormEvent) {
    event?.preventDefault();
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/auth/password-reset/request", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email }),
      });
      const data = await response.json();
      if (!response.ok || typeof data.challengeId !== "string") {
        setError(data.message || "We couldn't request a reset. Try again.");
        return;
      }
      setChallengeId(data.challengeId);
      setCountdown(RESET_COOLDOWN_SECONDS);
      setCode("");
      setStep("confirm");
    } catch { setError("We couldn't connect. Please try again."); }
    finally { inFlight.current = false; setBusy(false); }
  }

  async function confirm(event: FormEvent) {
    event.preventDefault();
    if (inFlight.current) return;
    if (!policy.valid) { setError(policy.message || "Choose a stronger password."); return; }
    inFlight.current = true;
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/auth/password-reset/confirm", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, challengeId, code, password }),
      });
      const data = await response.json();
      if (!response.ok) { setError(data.message || "Verification failed. Try again."); return; }
      setPassword(""); setCode(""); setChallengeId(""); setVisible(false);
      setStep("done");
    } catch { setError("We couldn't connect. Please try again."); }
    finally { inFlight.current = false; setBusy(false); }
  }

  return <div className={`${styles.step} space-y-4`}>
    {step !== "done" && <button type="button" className={styles.linkAction} onClick={() => onReturn(email)} disabled={busy}>
      <ArrowLeft size={14} aria-hidden="true" /> Back to email sign in
    </button>}
    {step === "request" && <>
      <div>
        <h2 ref={heading} tabIndex={-1} className="text-lg font-bold">Recover your password</h2>
        <p className={styles.muted}>Enter the email address linked to your account. If you registered with Google, continue using Google instead.</p>
      </div>
      <form className="space-y-3" onSubmit={requestCode}>
        <label className={styles.inputLabel} htmlFor={`${inputId}-email`}>Email address</label>
        <div className={styles.inputWrap}>
          <Mail size={16} aria-hidden="true" />
          <input id={`${inputId}-email`} type="email" autoComplete="email" required maxLength={254} value={email}
            onChange={(event) => setEmail(event.target.value)} disabled={busy} className="bg-transparent" />
        </div>
        {error && <p role="alert" className={`${styles.notice} ${styles.error}`}>{error}</p>}
        <button type="submit" disabled={busy} aria-busy={busy} className={`w-full ${styles.primary}`}>{busy ? "Requesting code…" : "Send reset code"}</button>
      </form>
    </>}
    {step === "confirm" && <>
      <div>
        <h2 ref={heading} tabIndex={-1} className="text-lg font-bold">Enter the code and new password</h2>
        <p role="status" className={styles.muted}>{RESET_REQUEST_MESSAGE}</p>
        <p className={styles.muted}>Email: {email}</p>
        <button type="button" className={styles.linkAction} disabled={busy} onClick={() => { setCode(""); setPassword(""); setChallengeId(""); setError(""); setStep("request"); }}>Change email</button>
      </div>
      <form className="space-y-3" onSubmit={confirm}>
        <div>
          <label className={styles.inputLabel} htmlFor={`${inputId}-code`}>Six-digit reset code</label>
          <div className={styles.inputWrap}>
            <input id={`${inputId}-code`} type="text" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" required
              value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))} disabled={busy} className="bg-transparent" />
          </div>
        </div>
        <div>
          <label className={styles.inputLabel} htmlFor={`${inputId}-password`}>New password</label>
          <div className={styles.inputWrap}>
            <Lock size={16} aria-hidden="true" />
            <input id={`${inputId}-password`} type={visible ? "text" : "password"} autoComplete="new-password" required
              aria-describedby={`${inputId}-requirements`} value={password} onChange={(event) => setPassword(event.target.value)}
              disabled={busy} className="bg-transparent" />
            <button type="button" className={styles.passwordToggle} aria-controls={`${inputId}-password`} aria-label={visible ? "Hide password" : "Show password"} onClick={() => setVisible(!visible)}>
              {visible ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
              <span>{visible ? "Hide" : "Show"}</span>
            </button>
          </div>
          <div id={`${inputId}-requirements`} className={styles.passwordRequirements}>
            <p>Choose a unique password:</p>
            <ul>{policy.requirements.map(({ label, met }) => <li key={label} data-met={met}>{met ? <CheckCircle2 size={15} aria-hidden="true" /> : <Circle size={15} aria-hidden="true" />}{label}{met ? " — met" : ""}</li>)}</ul>
            <p role="status">{password && policy.message ? policy.message : policy.valid ? "Password meets the requirements." : ""}</p>
          </div>
        </div>
        {error && <p role="alert" className={`${styles.notice} ${styles.error}`}>{error}</p>}
        <button type="submit" disabled={busy || code.length !== 6 || !policy.valid} aria-busy={busy} className={`w-full ${styles.primary}`}>
          {busy ? "Resetting password…" : "Reset password"}
        </button>
      </form>
      {countdown > 0 ? <p className={styles.muted}>Request a new code in {countdown}s.</p> :
        <button type="button" onClick={() => void requestCode()} disabled={busy} className={styles.linkAction}>Resend reset code</button>}
    </>}
    {step === "done" && <>
      <div role="status" className="space-y-3">
        <CheckCircle2 size={30} aria-hidden="true" />
        <h2 ref={heading} tabIndex={-1} className="text-lg font-bold">Password reset successfully</h2>
        <p className={styles.muted}>Sign in with your new password. Previous web sessions are no longer valid.</p>
      </div>
      <button type="button" onClick={() => onReturn(email)} className={`w-full ${styles.primary}`}>Sign in</button>
    </>}
  </div>;
}
