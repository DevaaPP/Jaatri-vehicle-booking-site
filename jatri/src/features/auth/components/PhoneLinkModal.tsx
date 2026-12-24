"use client";

import axios from "axios";
import { isStaffAccount } from "@/lib/authNavigation";
import { consumeSignInPhonePrompt, normalizeIndianMobile } from "@/lib/phoneVerificationPrompt";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowLeft,
  Loader2,
  CheckCircle2,
  AlertCircle,
  ShieldCheck,
} from "lucide-react";
import { useEffect, useState, useRef, useId } from "react";
import { useDispatch, useSelector } from "react-redux";
import { RootState, AppDispatch } from "@/redux/store";
import { setUserData } from "@/redux/userSlice";
import AuthDialog from "./AuthDialog";
import styles from "./auth-dialog.module.css";

export default function PhoneLinkModal({ phoneChannels }: { phoneChannels: { sms: boolean; whatsapp: boolean } }) {
  const dispatch = useDispatch<AppDispatch>();
  const { userData } = useSelector((state: RootState) => state.user);

  const [isOpen, setIsOpen] = useState(false);
  const [step, setStep] = useState<"phone" | "otp">("phone");
  const [mobileNumber, setMobileNumber] = useState("");
  const [otp, setOtp] = useState(["", "", "", "", "", ""]);
  const [sendingOtp, setSendingOtp] = useState(false);
  const [sentChannel, setSentChannel] = useState<"whatsapp" | "sms">("sms");
  const [challengeId, setChallengeId] = useState("");
  const sendingRef = useRef(false);
  const [verifyingOtp, setVerifyingOtp] = useState(false);
  const [countdown, setCountdown] = useState(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const phoneInputId = useId();
  const otpInputRefs = useRef<(HTMLInputElement | null)[]>([]);

  // Phone entry is shown only after sign-in or on an intentional service request.
  useEffect(() => {
    const handleOpen = () => {
      setErrorMessage(null);
      setSuccessMessage(null);
      setStep("phone");
      setOtp(["", "", "", "", "", ""]);
      setMobileNumber(normalizeIndianMobile(userData?.mobileNumber || ""));
      setIsOpen(true);
    };
    window.addEventListener("open-phone-link-modal", handleOpen);
    if (isStaffAccount(userData?.role) || (userData?.isMobileVerified && userData.mobileNumber)) {
      consumeSignInPhonePrompt();
      setIsOpen(false);
    } else if (userData && consumeSignInPhonePrompt()) {
      handleOpen();
    }
    return () => window.removeEventListener("open-phone-link-modal", handleOpen);
  }, [userData?.isMobileVerified, userData?.mobileNumber, userData?._id, userData?.role]);

  useEffect(() => {
    if (countdown <= 0) return;
    const interval = setInterval(() => setCountdown((c) => c - 1), 1000);
    return () => clearInterval(interval);
  }, [countdown]);

  const handleDismiss = () => {
    setIsOpen(false);
  };

  const handleSendOtp = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (sendingRef.current || sendingOtp) return;
    if (!phoneChannels.sms && !phoneChannels.whatsapp) { setErrorMessage("Phone verification is temporarily unavailable."); return; }

    const cleaned = mobileNumber.replace(/\D/g, "");
    const tenDigits = cleaned.length >= 10 ? cleaned.slice(-10) : cleaned;

    if (tenDigits.length !== 10) {
      setErrorMessage("Please enter a valid 10-digit mobile number");
      return;
    }

    try {
      sendingRef.current = true;
      setSendingOtp(true);
      setErrorMessage(null);

      const res = await axios.post("/api/auth/phone/send-otp", {
        mobileNumber: tenDigits, purpose: "link",
        channel: phoneChannels.sms ? "sms" : "whatsapp",
        challengeId: challengeId || undefined,
      });

      if (res.data.success) {
        if (typeof res.data.challengeId !== "string") throw new Error("Verification request was not confirmed");
        setSentChannel(res.data.channel === "whatsapp" ? "whatsapp" : "sms");
        setChallengeId(res.data.challengeId);
        setOtp(["", "", "", "", "", ""]);
        setStep("otp");
        setCountdown(res.data.resendAfter || 60);
      } else {
        setErrorMessage(res.data.error || "Could not send your verification code. Please try again.");
      }
    } catch (err: any) {
      setErrorMessage(err.response?.data?.error || "Could not send your verification code. Please try again.");
    } finally {
      sendingRef.current = false;
      setSendingOtp(false);
    }
  };

  const handleVerifyOtp = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();

    const code = otp.join("");
    if (code.length !== 6) {
      setErrorMessage("Please enter the complete 6-digit code");
      return;
    }

    const cleaned = mobileNumber.replace(/\D/g, "");
    const tenDigits = cleaned.length >= 10 ? cleaned.slice(-10) : cleaned;

    try {
      setVerifyingOtp(true);
      setErrorMessage(null);

      const res = await axios.post("/api/auth/phone/link", {
        mobileNumber: tenDigits,
        otp: code,
        challengeId,
      });

      if (res.data.success) {
        setSuccessMessage("Phone verified and linked successfully!");
        // Update user state in Redux
        if (userData) {
          dispatch(
            setUserData({
              ...userData,
              mobileNumber: tenDigits,
              isMobileVerified: true,
            })
          );
        }
        setTimeout(() => {
          setIsOpen(false);
          setSuccessMessage(null);
        }, 1500);
      } else {
        setErrorMessage(res.data.error || "Verification failed");
      }
    } catch (err: any) {
      setErrorMessage(err.response?.data?.error || "Invalid OTP code");
    } finally {
      setVerifyingOtp(false);
    }
  };

  return (
    <AuthDialog open={isOpen} onClose={handleDismiss} title="Verify your mobile number" subtitle="Used to coordinate pickups with your driver." phoneLink focusKey={step}>
      <p className="sr-only" role="status">{step === "otp" ? `Verification code requested via ${sentChannel === "sms" ? "SMS" : "WhatsApp"}.` : ""}</p>
      {errorMessage && (
        <div role="alert" className={`${styles.notice} ${styles.error}`}>
          <AlertCircle size={14} className="flex-shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}

      {successMessage && (
        <div role="status" className={`${styles.notice} ${styles.success}`}>
          <CheckCircle2 size={16} />
          <span>{successMessage}</span>
        </div>
      )}

      <AnimatePresence mode="wait">
        {step === "phone" ? (
          <motion.form
            key="phone_step"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            onSubmit={handleSendOtp}
            className="space-y-3.5"
          >
            <div>
              <label className={styles.inputLabel} htmlFor={phoneInputId}>
                Mobile Number
              </label>
              <div className={styles.inputWrap}>
                <div className="flex items-center gap-1.5 pr-2 border-r border-[var(--border-default)] flex-shrink-0">
                  <span className="text-sm">🇮🇳</span>
                  <span className="text-xs font-bold text-[var(--text-primary)]">+91</span>
                </div>
                <input
                  type="tel"
                  id={phoneInputId}
                  autoComplete="tel-national"
                  inputMode="numeric"
                  required
                  placeholder="10-digit mobile number"
                  value={mobileNumber}
                  onChange={(e) =>
                    setMobileNumber(normalizeIndianMobile(e.target.value))
                  }
                  className="bg-transparent"
                />
              </div>
            </div>

            <div className={`${styles.notice} ${styles.success}`}>
              <ShieldCheck size={14} className="shrink-0" />
              <span>{phoneChannels.sms ? "We’ll send a six-digit SMS code to your mobile." : phoneChannels.whatsapp ? "We’ll send a six-digit WhatsApp code." : "Phone verification is temporarily unavailable."}</span>
            </div>

            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={handleDismiss}
                className={`flex-1 ${styles.secondary}`}
              >
                Skip for Now
              </button>
              <button
                type="submit"
                disabled={sendingOtp || (!phoneChannels.sms && !phoneChannels.whatsapp) || mobileNumber.replace(/\D/g, "").length !== 10}
                className={`flex-1 ${styles.primary}`}
              >
                {sendingOtp ? (
                  <>
                    <Loader2 size={13} className="animate-spin" /> Sending…
                  </>
                ) : (
                  <>
                    Send Code
                  </>
                )}
              </button>
            </div>
          </motion.form>
        ) : (
          <motion.form
            key="otp_step"
            initial={{ opacity: 0, x: 20 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -20 }}
            onSubmit={handleVerifyOtp}
            className="space-y-4"
          >
            <div>
              <button
                type="button"
                onClick={() => setStep("phone")}
                className={styles.linkAction}
              >
                <ArrowLeft size={12} /> Change +91 {mobileNumber}
              </button>
              <p className={styles.muted}>
                Enter the 6-digit verification code requested for this mobile number:
              </p>
            </div>

            <div className={styles.otpGrid}>
              {otp.map((digit, i) => (
                <input
                  key={i}
                  ref={(el) => {
                    otpInputRefs.current[i] = el;
                  }}
                  type="text"
                  inputMode="numeric"
                  maxLength={1}
                  value={digit}
                  onChange={(e) => {
                    const val = e.target.value.replace(/\D/g, "");
                    if (!val) {
                      const copy = [...otp];
                      copy[i] = "";
                      setOtp(copy);
                      return;
                    }
                    if (val.length > 1) {
                      const digits = val.slice(0, 6).split("");
                      const copy = [...otp];
                      digits.forEach((d, idx) => {
                        if (i + idx < 6) copy[i + idx] = d;
                      });
                      setOtp(copy);
                      const nextIdx = Math.min(i + digits.length, 5);
                      otpInputRefs.current[nextIdx]?.focus();
                      return;
                    }
                    const copy = [...otp];
                    copy[i] = val;
                    setOtp(copy);
                    if (val && i < 5) otpInputRefs.current[i + 1]?.focus();
                  }}
                  onPaste={(e) => {
                    e.preventDefault();
                    const pasted = e.clipboardData.getData("text").replace(/\D/g, "").slice(0, 6);
                    if (!pasted) return;
                    const digits = pasted.split("");
                    const copy = [...otp];
                    digits.forEach((d, idx) => {
                      if (i + idx < 6) copy[i + idx] = d;
                    });
                    setOtp(copy);
                    const nextIdx = Math.min(i + digits.length, 5);
                    otpInputRefs.current[nextIdx]?.focus();
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Backspace" && !otp[i] && i > 0) {
                      otpInputRefs.current[i - 1]?.focus();
                    }
                  }}
                  aria-label={`Verification code digit ${i + 1} of 6`}
                  autoComplete={i === 0 ? "one-time-code" : "off"}
                />
              ))}
            </div>

            <button
              type="submit"
              disabled={verifyingOtp || otp.join("").length !== 6}
              className={`w-full ${styles.primary}`}
            >
              {verifyingOtp ? (
                <>
                  <Loader2 size={13} className="animate-spin" /> Verifying…
                </>
              ) : (
                <>
                  <CheckCircle2 size={14} /> Verify & Link Number
                </>
              )}
            </button>

            <div className="text-center">
              {countdown > 0 ? (
                <p className={styles.muted}>
                  Resend in <strong className="text-[var(--text-primary)]">{countdown}s</strong>
                </p>
              ) : (
                <button
                  type="button"
                  onClick={() => handleSendOtp()}
                  disabled={sendingOtp}
                  className={styles.linkAction}
                >
                  {sendingOtp ? "Sending…" : "Send another code"}
                </button>
              )}
            </div>
          </motion.form>
        )}
      </AnimatePresence>
    </AuthDialog>
  );
}
