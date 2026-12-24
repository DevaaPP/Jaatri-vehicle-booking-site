"use client";
import { useEffect, useRef, useState } from "react";
import { useSession } from "next-auth/react";
import axios from "axios";
import { AlertCircle, GraduationCap, ChevronRight, Loader2, CheckCircle2 } from "lucide-react";
import Nav from "@/shared/components/Nav";
import Footer from "@/shared/components/Footer";
import RiderPageHead from "@/features/rider/components/RiderPageHead";
import { validateStudentEmail } from "@/lib/studentVerification";
import { studentStatusLabel } from "@/lib/studentProfileStatus";
import { useTranslation } from "@/context/LanguageContext";
import useSignInNavigation from "@/features/auth/useSignInNavigation";
import Link from "next/link";

export default function StudentVerificationScreen() {
  const { status } = useSession();
  const { t } = useTranslation();
  const openSignIn = useSignInNavigation();
  const stepHeading = useRef<HTMLHeadingElement>(null);
  const otpInput = useRef<HTMLInputElement>(null);
  /* ── STUDENT PROGRAM STATE ── */
  const [studentData, setStudentData] = useState<any | null>(null);
  const [loadingStudent, setLoadingStudent] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [applying, setApplying] = useState(false);
  const [studentStep, setStudentStep] = useState<1 | 2 | 3>(1);
  const [institutionName, setInstitutionName] = useState("");
  const [verifyMethod, setVerifyMethod] = useState<
    "institutional_email" | "student_id" | "enrollment_document"
  >("institutional_email");
  const [eduEmail, setEduEmail] = useState("");
  const [studentFullName, setStudentFullName] = useState("");
  const [studentIdNumber, setStudentIdNumber] = useState("");
  const [studentEvidence, setStudentEvidence] = useState<File | null>(null);
  const [studentEvidenceId, setStudentEvidenceId] = useState<string | null>(null);
  const [documentType, setDocumentType] = useState("Bonafide Certificate");
  const [academicYear, setAcademicYear] = useState("2026-2027");
  const [submittingStudent, setSubmittingStudent] = useState(false);
  const [studentError, setStudentError] = useState<string | null>(null);
  const [verifiedResult, setVerifiedResult] = useState<any | null>(null);
  const [studentOtp, setStudentOtp] = useState("");
  const [studentRequiresOtp, setStudentRequiresOtp] = useState(false);
  const [studentResendCooldown, setStudentResendCooldown] = useState(0);


  const fetchStudentStatus = async () => {
    setLoadingStudent(true); setLoadError(false);
    try {
      const { data } = await axios.get("/api/user/verify-student");
      if (!data.success) throw new Error("Verification unavailable");
      setStudentData(data);
    } catch { setLoadError(true); } finally { setLoadingStudent(false); }
  };
  useEffect(() => { if (status === "authenticated") void fetchStudentStatus(); }, [status]);
  useEffect(() => {
    if (studentResendCooldown <= 0) return;
    const timer = setTimeout(() => setStudentResendCooldown(value => Math.max(0, value - 1)), 1000);
    return () => clearTimeout(timer);
  }, [studentResendCooldown]);
  useEffect(() => { if (applying) stepHeading.current?.focus({ preventScroll: true }); }, [applying, studentStep]);
  useEffect(() => { if (studentRequiresOtp) otpInput.current?.focus(); }, [studentRequiresOtp]);
  const handleVerifyStudent = async (e: React.FormEvent, resend = false) => {
    e.preventDefault();
    if (submittingStudent) return;
    setStudentError(null);

    if (!institutionName.trim()) {
      setStudentError("Please enter your college or university name.");
      return;
    }

    if (verifyMethod === "institutional_email") {
      const emailValidation = validateStudentEmail(eduEmail);
      if (!emailValidation.isValid) {
        setStudentError(
          emailValidation.reason ||
            "Please enter a valid accredited institutional email (.edu / .ac.in / .edu.in / .res.in)."
        );
        return;
      }

      if (!resend && studentRequiresOtp && (!studentOtp.trim() || studentOtp.trim().length < 6)) {
        setStudentError("Please enter the 6-digit confirmation code.");
        return;
      }
    } else if (verifyMethod === "student_id") {
      if (!studentFullName.trim() || !studentIdNumber.trim()) {
        setStudentError("Please provide your full student name and Student ID / Roll number.");
        return;
      }
    } else if (verifyMethod === "enrollment_document") {
      if (!studentFullName.trim()) {
        setStudentError("Please provide your student name.");
        return;
      }
    }

    if (verifyMethod !== "institutional_email" && (!studentIdNumber.trim() || !studentEvidence)) {
      setStudentError("Enter your student ID and choose a current enrollment image."); return;
    }
    try {
      setSubmittingStudent(true);
      const payload: any = {
        method: verifyMethod,
        institutionName: institutionName.trim(),
        eduEmail: eduEmail.trim(),
        studentName: studentFullName.trim(),
        studentIdNumber: studentIdNumber.trim(),
        documentType,
        academicYear,
      };

      if (verifyMethod === "institutional_email") {
        if (!studentRequiresOtp || resend) {
          payload.action = "send_otp";
        } else {
          payload.action = "verify_otp";
          payload.otp = studentOtp.trim();
        }
      }

      if (verifyMethod !== "institutional_email" && studentEvidence) {
        if (studentEvidenceId) payload.evidenceId = studentEvidenceId;
        else {
          const form = new FormData(); form.append("evidence", studentEvidence);
          const upload = await axios.post("/api/user/student-evidence", form);
          payload.evidenceId = upload.data.evidenceId; setStudentEvidenceId(upload.data.evidenceId);
        }
      }
      const res = await axios.post("/api/user/verify-student", payload);

      if (res.data.success) {
        if (res.data.requiresOtp) {
          setStudentRequiresOtp(true);
          setStudentOtp("");
          setStudentResendCooldown(60);
        } else {
          setStudentEvidence(null); setStudentEvidenceId(null);
          setVerifiedResult(res.data);
          setStudentStep(3);
          fetchStudentStatus();
        }
      } else {
        setStudentError(res.data.message || "Verification failed. Please check your details.");
      }
    } catch (err: any) {
      setStudentError(err.response?.data?.message || "Failed to submit verification. Please try again.");
    } finally {
      setSubmittingStudent(false);
    }
  };


  const start = () => {
    setStudentStep(1); setStudentError(null); setStudentRequiresOtp(false); setStudentOtp("");
    setStudentEvidence(null); setStudentEvidenceId(null); setApplying(true);
  };
  const config = studentData?.config;
  const allowedToApply = studentData && studentData.status !== "pending" &&
    (studentData.status !== "verified" || studentData.canReverify);
  return (
    <div className="min-h-screen bg-[var(--background)] text-[var(--text-primary)] flex flex-col">
      <Nav />
      <main className="mx-auto w-full max-w-[48rem] flex-1 px-4 pb-16 pt-24 sm:px-7 sm:pt-28">
        <RiderPageHead section="Your account" title="Student verification" description="Verify your enrollment to access eligible student ride concessions." />
        {status === "unauthenticated" ? <section className="space-y-3 rounded-xl border border-[var(--border-default)] bg-[var(--surface-raised)] p-5">
          <h2 className="font-semibold">Sign in to manage student verification</h2><button type="button" onClick={() => openSignIn()} className="min-h-11 rounded-lg bg-[var(--action-bg)] text-[var(--action-fg)] px-4 font-semibold">Sign in</button>
        </section> : status === "loading" || loadingStudent && !applying ? <p role="status">Loading student status…</p> :
        loadError && !applying ? <section className="space-y-3"><p role="alert">Could not load student verification. Please try again.</p><button type="button" className="min-h-11 rounded-lg border border-[var(--border-default)] px-4" onClick={() => void fetchStudentStatus()}>Retry</button></section> :
        applying ? <section className="space-y-4 rounded-xl border border-[var(--border-default)] bg-[var(--surface-raised)] p-4 sm:p-7">
          <div className="flex flex-wrap gap-2 items-start justify-between">
            <div><h2 ref={stepHeading} tabIndex={-1} className="text-lg font-bold">{studentStep === 1 ? "Institution and verification method" : studentStep === 2 ? "Verification details" : "Verification result"}</h2>
            <p role="status" className="mt-1 text-sm text-[var(--text-secondary)]">{studentStep === 3 ? "Complete" : `Step ${studentStep} of 2`}</p></div>
            {studentStep !== 3 && <button type="button" disabled={submittingStudent} className="min-h-11 rounded-lg border border-[var(--border-default)] px-3" onClick={() => setApplying(false)}>Cancel</button>}
          </div>
                {studentError && (
                  <div className="mb-4 p-3 rounded-[8px] bg-[#faebe8] dark:bg-[#341814] border border-[#E34222]/30 dark:border-[#E06A50]/40 text-[#a03226] dark:text-[#ff9d89] text-xs flex items-center gap-2">
                    <AlertCircle size={15} className="shrink-0 text-[#a03226] dark:text-[#ff9d89]" />
                    <span role="alert">{studentError}</span>
                  </div>
                )}

                {/* STEP 1: Institution & Method */}
                {studentStep === 1 && (
                  <div className="space-y-4">
                    <div>
                      <label htmlFor="student-institution" className="text-sm font-semibold text-[var(--text-secondary)] block mb-1.5">
                        {t("student.institution", "College / University Name")} *
                      </label>
                      <input id="student-institution"
                        type="text"
                        required
                        value={institutionName}
                        onChange={(e) => setInstitutionName(e.target.value)}
                        placeholder="e.g. Gauhati University, IIT Guwahati, Cotton University"
                        className="w-full min-h-11 px-4 py-3 rounded-[8px] border border-[var(--border-default)] bg-white dark:bg-[#142238] text-sm font-semibold text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:border-[#142238] dark:focus:border-[#365671] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
                      />
                    </div>

                    <div>
                      <p className="text-sm font-semibold text-[var(--text-secondary)] block mb-2">
                        {t("student.method", "Verification Method")}
                      </p>
                      <div className="space-y-2">
                        {[
                          {
                            id: "institutional_email",
                            label: t("student.methodEmail", "College Email (.edu / .ac.in)"),
                            desc: "Fastest verification via your accredited university email",
                          },
                          {
                            id: "student_id",
                            label: t("student.methodId", "Student ID Card"),
                            desc: "Verify using student name, ID/Roll number & enrollment year",
                          },
                          {
                            id: "enrollment_document",
                            label: t("student.methodDoc", "Enrollment / Bonafide Document"),
                            desc: "Admission letter, bonafide certificate or enrollment proof",
                          },
                        ].map((m) => (
                          <label
                            key={m.id}
                            className={`flex items-start gap-3 p-3.5 rounded-[10px] border cursor-pointer transition ${
                              verifyMethod === m.id
                                ? "border-[#142238] dark:border-[#365671] bg-[#ddede8]/50 dark:bg-[#263d54]/50"
                                : "border-[var(--border-default)] hover:bg-white dark:hover:bg-[#263d54]"
                            }`}
                          >
                            <input
                              type="radio"
                              name="verifyMethod"
                              checked={verifyMethod === m.id}
                              onChange={() => { setVerifyMethod(m.id as typeof verifyMethod); setStudentRequiresOtp(false); setStudentOtp(""); setStudentEvidence(null); setStudentEvidenceId(null); }}
                              className="mt-1 text-[#142238] focus:ring-[#142238]"
                            />
                            <div>
                              <p className="text-xs font-bold text-[var(--text-primary)]">{m.label}</p>
                              <p className="text-[11px] text-[var(--text-secondary)] leading-snug">{m.desc}</p>
                            </div>
                          </label>
                        ))}
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={!institutionName.trim()}
                      onClick={() => {
                        setStudentError(null);
                        setStudentStep(2);
                      }}
                      className="w-full min-h-11 bg-[#142238] hover:bg-[#101c2f] dark:bg-[#365671] dark:hover:bg-[#406780] disabled:opacity-40 text-white font-bold text-xs py-3.5 rounded-[8px] flex items-center justify-center gap-2 transition cursor-pointer"
                    >
                      {t("common.continue", "Continue")}
                      <ChevronRight size={14} />
                    </button>
                  </div>
                )}

                {/* STEP 2: Input Details */}
                {studentStep === 2 && (
                  <form onSubmit={handleVerifyStudent} className="space-y-4">
                    {verifyMethod === "institutional_email" ? (
                      <div className="space-y-3">
                        <div>
                          <label htmlFor="student-email" className="text-sm font-semibold text-[var(--text-secondary)] block mb-1.5">
                            Institutional Email Address *
                          </label>
                          <input id="student-email"
                            type="email"
                            required
                            disabled={studentRequiresOtp}
                            value={eduEmail}
                            onChange={(e) => setEduEmail(e.target.value)}
                            placeholder="e.g. yourname@university.edu or .ac.in"
                            className="w-full min-h-11 px-4 py-3 rounded-[8px] border border-[var(--border-default)] bg-white dark:bg-[#142238] text-sm font-semibold text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:border-[#142238] dark:focus:border-[#365671] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] disabled:opacity-60"
                          />
                          <p className="text-xs text-[var(--text-secondary)] mt-1">
                            Must be an accredited institutional email (.edu, .ac.in, .edu.in, .ac.uk, etc.)
                          </p>
                        </div>

                        {studentRequiresOtp && (
                          <div className="p-4 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded-[10px] space-y-2">
                            <label htmlFor="student-email-code" className="text-sm font-semibold text-[#142238] dark:text-emerald-300 block">
                              Enter 6-Digit Email Code *
                            </label>
                            <input ref={otpInput} id="student-email-code"
                              type="text"
                              inputMode="numeric"
                              autoComplete="one-time-code"
                              maxLength={6}
                              placeholder="· · · · · ·"
                              value={studentOtp}
                              onChange={(e) => setStudentOtp(e.target.value.replace(/\D/g, ""))}
                              className="w-full min-h-11 px-4 py-3 text-center text-xl tracking-[0.4em] font-mono font-bold rounded-[8px] border border-emerald-300 dark:border-emerald-700 bg-white dark:bg-[#142238] text-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
                                                            required
                            />
                            <div className="flex flex-wrap gap-2 items-center justify-between text-sm pt-1">
                              <button
                                type="button"
                                disabled={submittingStudent}
                                onClick={() => {
                                  setStudentRequiresOtp(false);
                                  setStudentOtp("");
                                }}
                                className="min-h-11 text-[var(--text-secondary)] hover:underline cursor-pointer focus-visible:outline-2"
                              >
                                Edit Email
                              </button>
                              <button
                                type="button"
                                disabled={studentResendCooldown > 0 || submittingStudent}
                                onClick={(event) => void handleVerifyStudent(event, true)}
                                className="min-h-11 text-[var(--text-primary)] font-bold hover:underline disabled:opacity-50 disabled:no-underline cursor-pointer focus-visible:outline-2"
                              >
                                {studentResendCooldown > 0 ? `Resend in ${studentResendCooldown}s` : "Resend Code"}
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    ) : verifyMethod === "student_id" ? (
                      <div className="space-y-3">
                        <div>
                          <label htmlFor="student-name" className="text-sm font-semibold text-[var(--text-secondary)] block mb-1">
                            {t("student.studentName", "Student Full Name")} *
                          </label>
                          <input id="student-name"
                            type="text"
                            required
                            value={studentFullName}
                            onChange={(e) => setStudentFullName(e.target.value)}
                            placeholder="Full name as printed on ID"
                            className="w-full min-h-11 px-4 py-2.5 rounded-[8px] border border-[var(--border-default)] bg-white dark:bg-[#142238] text-sm font-semibold text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:border-[#142238] dark:focus:border-[#365671] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
                          />
                        </div>
                        <div>
                          <label htmlFor="student-id" className="text-sm font-semibold text-[var(--text-secondary)] block mb-1">
                            {t("student.idNumber", "Student ID / Roll Number")} *
                          </label>
                          <input id="student-id"
                            type="text"
                            required
                            value={studentIdNumber}
                            onChange={(e) => setStudentIdNumber(e.target.value)}
                            placeholder="e.g. 2024CS1092"
                            className="w-full min-h-11 px-4 py-2.5 rounded-[8px] border border-[var(--border-default)] bg-white dark:bg-[#142238] text-sm font-semibold text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:border-[#142238] dark:focus:border-[#365671] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
                          />
                        </div>
                        <div>
                          <label htmlFor="student-academic-year" className="text-sm font-semibold text-[var(--text-secondary)] block mb-1">
                            {t("student.academicYear", "Current Academic Year")}
                          </label>
                          <input id="student-academic-year"
                            type="text"
                            value={academicYear}
                            onChange={(e) => setAcademicYear(e.target.value)}
                            className="w-full min-h-11 px-4 py-2.5 rounded-[8px] border border-[var(--border-default)] bg-white dark:bg-[#142238] text-sm font-semibold text-[var(--text-primary)] focus:border-[#142238] dark:focus:border-[#365671] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
                          />
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-3">
                        <div>
                          <label htmlFor="student-name" className="text-sm font-semibold text-[var(--text-secondary)] block mb-1">
                            {t("student.studentName", "Student Full Name")} *
                          </label>
                          <input id="student-name"
                            type="text"
                            required
                            value={studentFullName}
                            onChange={(e) => setStudentFullName(e.target.value)}
                            placeholder="Full name as per official records"
                            className="w-full min-h-11 px-4 py-2.5 rounded-[8px] border border-[var(--border-default)] bg-white dark:bg-[#142238] text-sm font-semibold text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:border-[#142238] dark:focus:border-[#365671] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
                          />
                        </div>
                        <div>
                          <label htmlFor="enrollment-id" className="block text-xs font-bold">Student ID / Enrollment number *</label>
                          <input id="enrollment-id" type="text" required value={studentIdNumber} onChange={e => setStudentIdNumber(e.target.value)} className="w-full min-h-11 rounded-lg border border-[var(--border-default)] px-3" />
                          <label htmlFor="student-document-type" className="text-sm font-semibold text-[var(--text-secondary)] block mb-1">
                            Document Type
                          </label>
                          <select id="student-document-type"
                            value={documentType}
                            onChange={(e) => setDocumentType(e.target.value)}
                            className="w-full min-h-11 px-4 py-2.5 rounded-[8px] border border-[var(--border-default)] bg-white dark:bg-[#142238] text-sm font-semibold text-[var(--text-primary)] focus:border-[#142238] dark:focus:border-[#365671] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
                          >
                            <option value="Bonafide Certificate" className="dark:bg-[#142238]">Bonafide Certificate</option>
                            <option value="Admission Letter" className="dark:bg-[#142238]">Admission / Enrollment Letter</option>
                            <option value="Current Academic Status" className="dark:bg-[#142238]">Current Academic Status Letter</option>
                          </select>
                        </div>
                        <div>
                          <label htmlFor="student-academic-year" className="text-sm font-semibold text-[var(--text-secondary)] block mb-1">
                            Academic Year
                          </label>
                          <input id="student-academic-year"
                            type="text"
                            value={academicYear}
                            onChange={(e) => setAcademicYear(e.target.value)}
                            className="w-full min-h-11 px-4 py-2.5 rounded-[8px] border border-[var(--border-default)] bg-white dark:bg-[#142238] text-sm font-semibold text-[var(--text-primary)] focus:border-[#142238] dark:focus:border-[#365671] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
                          />
                        </div>
                      </div>
                    )}

                    {verifyMethod !== "institutional_email" && (
                      <div className="space-y-2">
                        <label htmlFor="student-evidence" className="block text-sm font-semibold">Private enrollment evidence *</label>
                        <input id="student-evidence" type="file" accept="image/jpeg,image/png" required onChange={e => {setStudentEvidence(e.target.files?.[0] || null); setStudentEvidenceId(null);}}
                          className="block w-full min-h-11 text-sm border border-[var(--border-default)] rounded-lg p-2" />
                        <p className="text-xs text-[var(--text-secondary)]">JPEG or PNG up to 2 MB. Visible only to authorized verification staff; expires after 30 days for automatic deletion. Do not upload unrelated identity or bank documents.</p>
                      </div>
                    )}
                    <div className="p-3 bg-white/70 dark:bg-[#263d54]/70 border border-[var(--border-default)] rounded-[8px] text-xs text-[var(--text-secondary)] leading-snug">
                      🔒 <b>DPDP Act Privacy Notice:</b> Your academic data is collected to verify student discount eligibility. Authorized staff may confirm enrollment with the issuing institution. It is not used for advertising.
                    </div>

                    <div className="flex items-center gap-2 pt-1">
                      <button
                        type="button"
                        disabled={submittingStudent}
                        onClick={() => { setStudentRequiresOtp(false); setStudentOtp(""); setStudentEvidenceId(null); setStudentStep(1); }}
                        className="min-h-11 px-4 py-3 rounded-[8px] border border-[var(--border-default)] text-[var(--text-primary)] text-xs font-bold bg-[var(--surface-raised)] hover:bg-[#f3f8f6] dark:hover:bg-[#2a425a] transition cursor-pointer"
                      >
                        {t("common.back", "Back")}
                      </button>
                      <button
                        type="submit"
                        disabled={submittingStudent}
                        className="min-h-11 flex-1 bg-[#142238] hover:bg-[#101c2f] dark:bg-[#365671] dark:hover:bg-[#406780] disabled:opacity-50 text-white font-bold text-xs py-3 rounded-[8px] flex items-center justify-center gap-2 transition cursor-pointer"
                      >
                        {submittingStudent ? (
                          <>
                            <Loader2 size={15} className="motion-safe:animate-spin" />
                            {studentRequiresOtp ? "Verifying..." : "Sending..."}
                          </>
                        ) : verifyMethod === "institutional_email" ? (
                          studentRequiresOtp ? "Verify & Activate" : "Send Verification Code"
                        ) : (
                          "Submit for Review"
                        )}
                      </button>
                    </div>
                  </form>
                )}

                {/* STEP 3: SUCCESS STATE */}
                {studentStep === 3 && (
                  <div className="text-center py-4 space-y-4">
                    <div className="w-16 h-16 rounded-full bg-emerald-100 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mx-auto shadow-inner">
                      <CheckCircle2 size={36} />
                    </div>

                    <div>
                      <h4 className="text-base font-bold text-[var(--text-primary)]">
                        {verifiedResult?.status === "pending"
                          ? "Application Submitted for Review ⏳"
                          : t("student.verified", "Student status verified")}
                      </h4>
                      <p className="text-xs text-[var(--text-secondary)] mt-1">
                        {verifiedResult?.status === "pending"
                          ? "Your enrollment evidence has been submitted. Check this page for the review result."
                          : "Your student concession is now active on eligible rides."}
                      </p>
                    </div>

                    <div className="p-4 bg-[var(--surface-subtle)] border border-[var(--border-default)] rounded-[12px] text-left space-y-1.5 text-xs text-[#142238] dark:text-[#91f2ce]">
                      <div className="flex flex-wrap gap-2 justify-between">
                        <span className="text-[#142238]/80 dark:text-[#b3cbd1]">Institution:</span>
                        <span className="font-bold">{institutionName}</span>
                      </div>
                      <div className="flex flex-wrap gap-2 justify-between">
                        <span className="text-[#142238]/80 dark:text-[#b3cbd1]">Annual Validity:</span>
                        <span className="font-bold">{config?.validityMonths ?? 12} months</span>
                      </div>
                      <div className="flex flex-wrap gap-2 justify-between">
                        <span className="text-[#142238]/80 dark:text-[#b3cbd1]">Max Discount:</span>
                        <span className="font-bold">₹{config?.maxDiscountCap ?? 50} per ride</span>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        setApplying(false);
                        setStudentStep(1);
                      }}
                      className="w-full min-h-11 bg-[#142238] hover:bg-[#101c2f] dark:bg-[#365671] dark:hover:bg-[#406780] text-white text-xs font-bold py-3.5 rounded-[8px] transition cursor-pointer"
                    >
                      {t("common.done", "Done")}
                    </button>
                  </div>
                )}

        </section> : <section className="space-y-4 rounded-xl border border-[var(--border-default)] bg-[var(--surface-raised)] p-4 sm:p-7">
          <div className="flex gap-3 items-center"><GraduationCap aria-hidden="true" size={26} /><div><h2 className="text-lg font-semibold">Your student status</h2><p role="status" className="text-sm text-[var(--text-secondary)]">{studentStatusLabel(studentData?.status ?? null)}</p></div></div>
          {studentData?.verification?.institutionName && <p className="text-sm break-words">Institution: {studentData.verification.institutionName}</p>}
          {studentData?.status === "verified" && <p className="text-sm">Your concession is active. {studentData.daysRemaining} days remaining.</p>}
          {studentData?.status === "pending" && <p className="text-sm">Your application is under review. Return here to check the result.</p>}
          {studentData?.status === "rejected" && <p className="text-sm break-words">{studentData.verification?.rejectionReason || "Your application was not approved. You can submit updated evidence."}</p>}
          {config && <p className="text-sm text-[var(--text-secondary)]">{config.discountPercentage}% off eligible rides, up to ₹{config.maxDiscountCap} per ride, for {config.validityMonths} months. Minimum fare ₹{config.minFare}. {config.allowStackingWithPromo ? "See checkout for applicable promotions." : "Cannot be combined with promo codes."}</p>}
          {allowedToApply && <button type="button" onClick={start} className="min-h-11 w-full rounded-lg bg-[var(--action-bg)] text-[var(--action-fg)] px-4 py-2 font-semibold sm:w-auto">{studentData.status === "verified" || studentData.status === "expired" ? "Re-verify enrollment" : "Apply for student verification"}</button>}
        </section>}
        <Link href="/profile" className="mt-5 inline-flex min-h-11 items-center text-sm underline underline-offset-4 font-semibold">Your profile</Link>
      </main>
      <Footer appSurface />
    </div>
  );
}
