"use client";

import { GlidingSwitch } from "@/shared/components/GlidingSelection";



import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useDispatch, useSelector } from "react-redux";
import { RootState, AppDispatch } from "@/redux/store";
import { setUserData } from "@/redux/userSlice";
import axios from "axios";
import { motion, AnimatePresence, MotionConfig } from "framer-motion";
import {
  User,
  Mail,
  Award,
  Calendar,
  Check,
  Loader2,
  Save,
  Users,
  UserPlus,
  Trash2,
  ShieldCheck,
  GraduationCap,
  AlertCircle,
  X,
  Sparkles,
  Clock,
  ChevronRight,
  CheckCircle2,
  LogOut,
} from "lucide-react";
import AccessibleDialog from "@/shared/components/AccessibleDialog";
import useGetMe from "@/shared/hooks/useGetMe";
import Nav from "@/shared/components/Nav";
import Footer from "@/shared/components/Footer";
import { useTranslation } from "@/context/LanguageContext";
import Link from "next/link";
import { normalizeIndianMobile } from "@/lib/phoneVerificationPrompt";
import { useSession } from "next-auth/react";
import useSignInNavigation from "@/features/auth/useSignInNavigation";
import { useSignOut } from "@/shared/hooks/useSignOut";
import { Gift, Phone, Settings, Wallet, LifeBuoy } from "lucide-react";
import { studentStatusLabel } from "@/lib/studentProfileStatus";

export default function ProfilePage() {
  const router = useRouter();
  const dispatch = useDispatch<AppDispatch>();
  const { userData } = useSelector((state: RootState) => state.user);
  const { data: session, status: sessionStatus } = useSession();
  const { t } = useTranslation();

  const [name, setName] = useState("");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [saveError, setSaveError] = useState("");
  const openSignIn = useSignInNavigation();
  const { refetch } = useGetMe(false);
  const [profileFetchFailed, setProfileFetchFailed] = useState(false);
  const [profileFetching, setProfileFetching] = useState(false);
  const hasCurrentProfile = Boolean(userData && session?.user?.id && String(userData._id) === session.user.id);
  const refreshProfile = async () => {
    setProfileFetching(true); setProfileFetchFailed(false);
    try { if (!await refetch()) setProfileFetchFailed(true); }
    finally { setProfileFetching(false); }
  };
  useEffect(() => {
    if (sessionStatus === "authenticated" && !hasCurrentProfile) void refreshProfile();
  }, [sessionStatus, session?.user?.id, hasCurrentProfile]);


  /* ── WOMEN'S SAFETY MATCHING STATE ── */
  const [safetyProfile, setSafetyProfile] = useState<{
    womenOnlyEligible: boolean;
    consentedAt: string | null;
  } | null>(null);
  const [updatingSafety, setUpdatingSafety] = useState(false);
  const [safetyMessage, setSafetyMessage] = useState<string | null>(null);

  const [studentStatus, setStudentStatus] = useState<string | null>(null);
  const [studentStatusUnavailable, setStudentStatusUnavailable] = useState(false);
  useEffect(() => {
    setStudentStatus(null); setStudentStatusUnavailable(false);
    if (sessionStatus !== "authenticated") return;
    const controller = new AbortController();
    axios.get("/api/user/verify-student", { signal: controller.signal })
      .then(({ data }) => { if (data.success) setStudentStatus(data.status); else setStudentStatusUnavailable(true); })
      .catch(() => { if (!controller.signal.aborted) setStudentStatusUnavailable(true); });
    return () => controller.abort();
  }, [sessionStatus, session?.user?.id]);

  /* ── FAMILY ACCOUNT STATE ── */
  const [family, setFamily] = useState<any | null>(null);
  const [loadingFamily, setLoadingFamily] = useState(false);
  const [showAddMember, setShowAddMember] = useState(false);
  const [memberName, setMemberName] = useState("");
  const [memberRelation, setMemberRelation] = useState("Spouse");
  const [memberPhone, setMemberPhone] = useState("");
  const [memberEmail, setMemberEmail] = useState("");
  const [addingMember, setAddingMember] = useState(false);
  const [familyMsg, setFamilyMsg] = useState<string | null>(null);
  const [familyError, setFamilyError] = useState("");
  const [updatingBilling, setUpdatingBilling] = useState(false);

  /* ── SIGN OUT STATE ── */
  const { isSigningOut, signOutError, handleSignOut } = useSignOut();

  /* ── DPDP ACCOUNT ERASURE STATE ── */
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleteSuccess, setDeleteSuccess] = useState(false);

  const handleDeleteAccount = async () => {
    try {
      setDeletingAccount(true);
      setDeleteError(null);
      const res = await axios.post("/api/user/delete-account");
      if (res.data.success) {
        setDeleteSuccess(true);
        setTimeout(() => {
          window.location.href = "/";
        }, 3000);
      } else {
        setDeleteError(res.data.error || "Failed to process erasure request");
      }
    } catch (err: any) {
      setDeleteError(
        err.response?.data?.error ||
          err.message ||
          "Failed to process account deletion"
      );
    } finally {
      setDeletingAccount(false);
    }
  };

  useEffect(() => {
    if (sessionStatus !== "authenticated") return;
    axios
      .get("/api/user/safety-matching")
      .then((res) => {
        if (res.data?.success) {
          setSafetyProfile({
            womenOnlyEligible: Boolean(res.data.safetyMatching?.womenOnlyEligible),
            consentedAt: res.data.safetyMatching?.consentedAt || null,
          });
        }
      })
      .catch(() => {});
  }, [sessionStatus]);

  const handleToggleWomenSafety = async (enabled: boolean) => {
    try {
      setUpdatingSafety(true);
      setSafetyMessage(null);
      const res = await axios.patch("/api/user/safety-matching", {
        womenOnlyEligible: enabled,
      });
      if (res.data?.success) {
        setSafetyProfile({
          womenOnlyEligible: Boolean(res.data.safetyMatching?.womenOnlyEligible),
          consentedAt: res.data.safetyMatching?.consentedAt || null,
        });
        setSafetyMessage(res.data.message || "Safety preferences updated successfully.");
      }
    } catch (err: any) {
      setSafetyMessage(err.response?.data?.message || "Failed to update safety preference. Please try again.");
    } finally {
      setUpdatingSafety(false);
    }
  };

  const fetchFamily = async () => {
    try {
      setLoadingFamily(true);
      const res = await axios.get("/api/user/family");
      if (res.data.success) {
        setFamily(res.data.family);
      }
    } catch (err) {
      console.error("Fetch family error:", err);
    } finally {
      setLoadingFamily(false);
    }
  };

  useEffect(() => {
    if (sessionStatus === "authenticated") fetchFamily();
  }, [sessionStatus]);

  const handleAddMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (addingMember || !memberName.trim()) return;
    setFamilyError("");
    try {
      setAddingMember(true);
      const res = await axios.post("/api/user/family/member", {
        name: memberName.trim(),
        relation: memberRelation,
        phone: memberPhone.trim(),
        email: memberEmail.trim(),
      });
      if (res.data.success) {
        setFamily(res.data.family);
        setMemberName("");
        setMemberPhone("");
        setMemberEmail("");
        setShowAddMember(false);
        setFamilyMsg("Member added successfully");
        setTimeout(() => setFamilyMsg(null), 3000);
      } else {
        setFamilyError(res.data.message || "Could not add the member. Check the details and try again.");
      }
    } catch (err: any) {
      setFamilyError(err.response?.data?.message || "Could not add the member. Please try again.");
    } finally {
      setAddingMember(false);
    }
  };

  const handleRemoveMember = async (memberId: string) => {
    if (!confirm("Are you sure you want to remove this family member?")) return;
    setFamilyError("");
    try {
      const res = await axios.delete(`/api/user/family/member?memberId=${memberId}`);
      if (res.data.success) {
        setFamily(res.data.family);
      }
    } catch (err: any) {
      setFamilyError("Could not remove the member. Please try again.");
    }
  };

  const handleToggleCentralBilling = async () => {
    if (!family || updatingBilling) return;
    const nextVal = !family.sharedPaymentEnabled;
    setUpdatingBilling(true);
    setFamilyError("");
    try {
      const res = await axios.post("/api/user/family", {
        sharedPaymentEnabled: nextVal,
      });
      if (res.data.success) {
        setFamily(res.data.family);
        setFamilyMsg(nextVal ? "Central billing enabled." : "Central billing disabled.");
      } else {
        setFamilyError("Could not change central billing. Please try again.");
      }
    } catch {
      setFamilyError("Could not change central billing. Please try again.");
    } finally {
      setUpdatingBilling(false);
    }
  };

  useEffect(() => {
    setName(userData?.name || "");
  }, [userData?.name]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving || !name.trim() || name.trim() === userData?.name) return;

    try {
      setSaving(true);
      setSaved(false);
      setSaveError("");
      const res = await axios.patch("/api/me", {
        name: name.trim(),
      });

      if (res.status === 200) {
        dispatch(setUserData(res.data));
        setSaved(true);
        setTimeout(() => setSaved(false), 3000);
      }
    } catch (err) {
      console.error(err);
      setSaveError("Could not save your profile. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <MotionConfig reducedMotion="user">
    <div className="w-full min-h-screen bg-[var(--background)] text-[var(--text-primary)] flex flex-col font-sans">
      <Nav />
      <main tabIndex={-1} className="relative z-10 mx-auto w-full min-w-0 max-w-[56rem] flex-1 px-4 pb-20 pt-24 sm:px-7 sm:pt-28">
        <header className="mb-5">
          <h1 className="text-[clamp(1.75rem,5vw,2.5rem)] font-bold leading-tight tracking-tight">Your profile</h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">Manage your personal information and account preferences.</p>
        </header>

        {sessionStatus === "unauthenticated" ? (
          <section className="space-y-3 rounded-[14px] border border-[var(--border-default)] bg-[var(--surface-raised)] p-5">
            <h2 className="text-lg font-bold">Sign in to your Jaatri account</h2>
            <p className="text-sm text-[var(--text-secondary)]">Sign in to manage your personal information and benefits.</p>
            <button type="button" onClick={() => openSignIn()} className="min-h-11 rounded-lg bg-[var(--action-bg)] text-[var(--action-fg)] px-4 font-semibold">Sign in</button>
          </section>
        ) : sessionStatus === "loading" || !hasCurrentProfile ? (
          <section className="space-y-3 rounded-xl border border-[var(--border-default)] bg-[var(--surface-raised)] p-5">
            {profileFetchFailed ? <>
              <p role="alert">We could not load your profile. Please try again.</p>
              <button type="button" disabled={profileFetching} onClick={() => void refreshProfile()} className="min-h-11 rounded-lg border border-[var(--border-default)] px-4">Retry</button>
            </> : <p role="status">Loading your profile…</p>}
          </section>
        ) : (
          <>
            <section className="min-w-0 rounded-[14px] border border-[var(--border-default)] bg-[var(--surface-raised)] p-4 sm:p-6" aria-labelledby="identity-heading">
              <div className="flex items-start gap-3 border-b border-[var(--border-default)] pb-4">
                <div aria-hidden="true" className="grid size-12 shrink-0 place-items-center rounded-xl bg-[var(--action-bg)] text-[var(--action-fg)] font-bold text-xl">{userData?.name?.charAt(0).toUpperCase() || "J"}</div>
                <div className="min-w-0 flex-1">
                  <h2 id="identity-heading" className="break-words font-bold text-lg">{userData?.name || "Your account"}</h2>
                  <p className="mt-1 text-sm text-[var(--text-secondary)] capitalize">{userData?.role === "user" ? "Rider account" : userData?.role === "vendor" ? "Partner account" : `${userData?.role || "Jaatri"} account`}{userData?.role === "vendor" && userData.vendorStatus ? ` · ${userData.vendorStatus}` : ""}</p>
                </div>
              </div>
              <form onSubmit={handleSave} className="mt-4 grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
                <div className="min-w-0">
                  <label htmlFor="profile-display-name" className="block mb-1 text-sm font-semibold">Display name</label>
                  <input id="profile-display-name" autoComplete="name" type="text" required value={name} onChange={(event) => setName(event.target.value)} className="w-full min-w-0 min-h-11 rounded-lg border border-[var(--border-interactive)] bg-[var(--surface)] px-3 text-base focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]" />
                </div>
                <button type="submit" aria-busy={saving} disabled={saving || !name.trim() || name.trim() === userData?.name} className="min-h-11 rounded-lg bg-[var(--action-bg)] text-[var(--action-fg)] px-4 font-semibold disabled:opacity-60 flex items-center justify-center gap-2">
                  {saving ? <Loader2 size={16} aria-hidden="true" className="motion-safe:animate-spin" /> : <Save size={16} aria-hidden="true" />}
                  {saving ? "Saving…" : "Save changes"}
                </button>
                {saveError && <p role="alert" className="text-sm font-semibold sm:col-span-2">{saveError}</p>}
                {saved && <p role="status" className="text-sm sm:col-span-2">Changes saved.</p>}
              </form>
              <dl className="mt-5 divide-y divide-[var(--border-default)]">
                <div className="grid min-w-0 grid-cols-1 gap-1 py-3 sm:grid-cols-[minmax(0,9rem)_minmax(0,1fr)] sm:gap-3">
                  <dt className="flex items-center gap-2 text-sm font-semibold"><Mail size={16} aria-hidden="true" className="shrink-0" /> Email address</dt>
                  <dd className="min-w-0 text-sm break-all text-[var(--text-secondary)]">{userData?.email || "Not added"}{userData?.isEmailVerified && <span className="block mt-1 font-medium text-[var(--text-primary)]">Verified</span>}</dd>
                </div>
                <div className="grid min-w-0 grid-cols-1 gap-1 py-3 sm:grid-cols-[minmax(0,9rem)_minmax(0,1fr)] sm:gap-3">
                  <dt className="flex items-center gap-2 text-sm font-semibold"><Phone size={16} aria-hidden="true" className="shrink-0" /> Mobile number</dt>
                  <dd className="min-w-0 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-[var(--text-secondary)]">
                    <span className="break-words">{userData?.mobileNumber ? `+91 ${normalizeIndianMobile(userData.mobileNumber)}` : "Not added"}{userData?.isMobileVerified ? " · Verified" : ""}</span>
                    {!userData?.isMobileVerified && !["admin", "support"].includes(userData?.role || "") && <button type="button" className="min-h-11 font-semibold underline underline-offset-4 text-[var(--text-primary)]" onClick={() => window.dispatchEvent(new CustomEvent("open-phone-link-modal"))}>Verify mobile number</button>}
                  </dd>
                </div>
                <div className="grid min-w-0 grid-cols-1 gap-1 py-3 sm:grid-cols-[minmax(0,9rem)_minmax(0,1fr)] sm:gap-3">
                  <dt className="flex items-center gap-2 text-sm font-semibold"><Calendar size={16} aria-hidden="true" className="shrink-0" /> Member since</dt>
                  <dd className="text-sm text-[var(--text-secondary)]">{userData?.createdAt ? new Date(userData.createdAt).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }) : "—"}</dd>
                </div>
              </dl>
            </section>

            <section className="mt-5 rounded-[14px] border border-[var(--border-default)] bg-[var(--surface-raised)] p-4 sm:p-6">
              <h2 className="mb-2 text-lg font-bold">Manage account</h2>
              <div className="divide-y divide-[var(--border-default)]">
                {[{ href: "/bookings", label: "Trips", Icon: Calendar }, { href: "/wallet", label: "Wallet", Icon: Wallet }, { href: "/settings", label: "Settings", Icon: Settings }, { href: "/help/requests", label: "Help centre", Icon: LifeBuoy }].map(({ href, label, Icon }) => (
                  <Link key={href} href={href} className="flex min-h-12 items-center gap-3 py-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]">
                    <Icon size={20} aria-hidden="true" className="shrink-0 text-[var(--text-secondary)]" /><span className="flex-1 min-w-0 font-semibold">{label}</span><ChevronRight size={20} aria-hidden="true" className="shrink-0" />
                  </Link>
                ))}
              </div>
            </section>

        <section aria-labelledby="profile-benefits-heading" className="mt-6 sm:mt-8 rounded-[14px] border border-[var(--border-default)] bg-[var(--surface-raised)] p-4 sm:p-6">
          <h2 id="profile-benefits-heading" className="mb-3 text-lg font-bold">Benefits and rewards</h2>
          <div className="divide-y divide-[var(--border-default)]">
            <Link href="/profile/student-verification" className="flex min-h-16 items-center gap-3 py-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]">
              <GraduationCap size={23} aria-hidden="true" className="shrink-0 text-[var(--text-secondary)]" />
              <div className="min-w-0 flex-1">
                <h3 className="font-semibold">Student verification</h3>
                <p className="mt-1 text-sm text-[var(--text-secondary)]">{studentStatusLabel(studentStatus, studentStatusUnavailable)}</p>
              </div>
              <ChevronRight size={20} aria-hidden="true" className="shrink-0" />
            </Link>
            <Link href="/referral" className="flex min-h-16 items-center gap-3 py-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]">
              <Gift size={23} aria-hidden="true" className="shrink-0 text-[var(--text-secondary)]" />
              <div className="min-w-0 flex-1">
                <h3 className="font-semibold">Referrals and rewards</h3>
                <p className="mt-1 text-sm text-[var(--text-secondary)]">Invite friends, claim a code and track your rewards.</p>
              </div>
              <ChevronRight size={20} aria-hidden="true" className="shrink-0" />
            </Link>
          </div>
        </section>

        {/* 🛡️ WOMEN'S SAFETY & PREFERENCE HUB */}
        <motion.div
          initial={{ opacity: 0, y: 15 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.08 }}
          className="mt-6 sm:mt-8 bg-[var(--surface-raised)] rounded-[14px] border border-[var(--border-default)] overflow-hidden"
        >
          <div className="p-4 sm:p-8 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-[#b3c8ca]/60 dark:border-[#4e697f]">
              <div className="flex items-start gap-3 min-w-0">
                <div className="w-12 h-12 rounded-[10px] bg-emerald-50 dark:bg-[#263d54] text-[#213650] dark:text-[#91f2ce] flex items-center justify-center font-bold shrink-0">
                  <ShieldCheck size={24} />
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-base sm:text-lg font-bold text-[var(--text-primary)] leading-tight">
                      Women&apos;s Safety Matching
                    </h3>
                    <span className="text-[10px] font-bold uppercase tracking-wider bg-emerald-50 dark:bg-[#263d54] text-[#213650] dark:text-[#91f2ce] border border-emerald-200 dark:border-[#365671] px-2 py-0.5 rounded-[4px]">
                      Zero Silent Fallback
                    </span>
                  </div>
                  <p className="text-xs text-[var(--text-secondary)] font-medium mt-0.5">
                    Match with verified female drivers and configure safety preferences.
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <span className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[6px] text-xs font-bold ${
                  safetyProfile?.womenOnlyEligible
                    ? "bg-emerald-50 dark:bg-[#263d54] text-[#213650] dark:text-[#91f2ce] border border-emerald-200 dark:border-[#365671]"
                    : "bg-[var(--surface-raised)] text-[var(--text-secondary)] border border-[var(--border-default)]"
                }`}>
                  {safetyProfile?.womenOnlyEligible ? "Enrolled for Women-Only Rides" : "Standard Preference"}
                </span>
              </div>
            </div>

            <div className="p-4 sm:p-5 bg-white/70 dark:bg-[#263d54]/70 border border-[var(--border-default)] rounded-[10px] space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <p className="text-xs text-[var(--text-primary)] font-bold">
                    Women-Only Driver Matching Eligibility
                  </p>
                  <p className="text-[11px] text-[var(--text-secondary)] leading-relaxed max-w-xl">
                    I self-attest that I am a woman passenger and request eligibility to be matched with verified female drivers who choose to receive women-only ride requests.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleToggleWomenSafety(!safetyProfile?.womenOnlyEligible)}
                  disabled={updatingSafety}
                  className={`shrink-0 px-5 py-2.5 rounded-[8px] text-xs font-bold uppercase tracking-wider transition cursor-pointer flex items-center justify-center gap-2 ${
                    safetyProfile?.womenOnlyEligible
                      ? "bg-[var(--surface-raised)] text-red-600 dark:text-red-400 border border-red-200 dark:border-red-900/60 hover:bg-red-50"
                      : "bg-[var(--brand-primary)] hover:bg-[var(--brand-strong)] text-white shadow-xs"
                  }`}
                >
                  {updatingSafety ? (
                    <Loader2 size={14} className="motion-safe:animate-spin" />
                  ) : safetyProfile?.womenOnlyEligible ? (
                    "Opt Out"
                  ) : (
                    "Confirm & Enable"
                  )}
                </button>
              </div>

              {safetyMessage && (
                <p role="status" className="text-sm text-[var(--text-secondary)] font-medium">
                  {safetyMessage}
                </p>
              )}
            </div>
          </div>
        </motion.div>

        {/* 👨👩👧 FAMILY ACCOUNT HUB */}
        <motion.div
          initial={{ opacity: 0, y: 15 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.1 }}
          className="mt-6 sm:mt-8 bg-[var(--surface-raised)] rounded-[14px] border border-[var(--border-default)] overflow-hidden"
        >
          <div className="p-4 sm:p-8 space-y-5 sm:space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 sm:pb-6 border-b border-[#b3c8ca]/60 dark:border-[#4e697f]">
              <div className="flex items-start gap-3 min-w-0">
                <div className="w-12 h-12 rounded-[10px] bg-[var(--surface-subtle)] text-[#142238] dark:text-[#91f2ce] flex items-center justify-center font-bold shrink-0">
                  <Users size={22} />
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-base sm:text-lg font-bold text-[var(--text-primary)] leading-tight">
                      {family?.familyName || "Family Account"}
                    </h3>
                    <span className="text-[10px] font-bold uppercase tracking-wider bg-[var(--surface-subtle)] text-[#142238] dark:text-[#91f2ce] border border-[var(--border-default)] px-2 py-0.5 rounded-[4px]">
                      {family?.members?.length || 0}/5 Members
                    </span>
                  </div>
                  <p className="text-xs text-[var(--text-secondary)] font-medium mt-0.5">
                    Share rides, manage billing, and track loved ones in real-time
                  </p>
                </div>
              </div>

              <button
                type="button"
                aria-expanded={showAddMember} onClick={() => setShowAddMember(!showAddMember)}
                className="min-h-[44px] inline-flex items-center justify-center gap-1.5 text-xs font-bold text-white bg-[#142238] hover:bg-[#101c2f] dark:bg-[#365671] dark:hover:bg-[#406780] px-4 py-2.5 rounded-[8px] transition w-full sm:w-auto cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#213650] focus-visible:ring-offset-2"
              >
                <UserPlus size={14} /> {showAddMember ? "Cancel" : "Add Member"}
              </button>
            </div>

            {/* Central Shared Billing Toggle */}
            <div className="flex flex-wrap items-center justify-between gap-3 p-4 bg-white/70 dark:bg-[#263d54]/70 border border-[var(--border-default)] rounded-[10px]">
              <div className="flex min-w-0 flex-1 items-center gap-3">
                <div className="w-8 h-8 shrink-0 rounded-[6px] bg-[var(--surface-raised)] border border-[var(--border-default)] text-[#142238] dark:text-[#91f2ce] flex items-center justify-center">
                  <ShieldCheck size={16} />
                </div>
                <div>
                  <h4 className="text-xs font-bold text-[var(--text-primary)]">Centralized Family Billing</h4>
                  <p className="text-[11px] text-[var(--text-secondary)]">Allow family members to ride using organizer's payment</p>
                </div>
              </div>
              <GlidingSwitch checked={Boolean(family?.sharedPaymentEnabled)} onClick={handleToggleCentralBilling} aria-label="Centralized family billing"
                disabled={!family || updatingBilling} aria-busy={updatingBilling} />
            </div>

            {familyError && <p role="alert" className="text-sm font-semibold">{familyError}</p>}
            <p role="status" className={familyMsg || updatingBilling ? "text-sm text-[var(--text-secondary)]" : "sr-only"}>{updatingBilling ? "Updating central billing…" : familyMsg}</p>
            {/* Inline Add Member Form */}
            <AnimatePresence>
              {showAddMember && (
                <motion.form
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: "auto" }}
                  exit={{ opacity: 0, height: 0 }}
                  onSubmit={handleAddMember}
                  className="bg-white/90 dark:bg-[#263d54] border border-[var(--border-default)] rounded-[10px] p-5 space-y-3 overflow-hidden"
                >
                  <p className="text-xs font-bold uppercase text-[var(--text-primary)] tracking-wider">Add Family Member</p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="min-w-0">
                      <label htmlFor="family-name" className="mb-1 block text-xs font-medium">Full name (required)</label>
                    <input id="family-name"
                      type="text"
                      required
                      placeholder="Full Name *"
                      value={memberName}
                      onChange={e => setMemberName(e.target.value)}
                      className="w-full min-w-0 min-h-11 bg-white dark:bg-[#142238] border border-[var(--border-default)] rounded-[8px] px-3.5 py-2.5 text-xs text-[var(--text-primary)] placeholder:text-[#4d6374]/60 dark:placeholder:text-[#b3cbd1]/40 outline-none focus:border-[#142238] dark:focus:border-[#365671]"
                    />
                    </div>
                    <div className="min-w-0">
                      <label htmlFor="family-relationship" className="mb-1 block text-xs font-medium">Relationship</label>
                    <select id="family-relationship"
                      value={memberRelation}
                      onChange={e => setMemberRelation(e.target.value)}
                      className="w-full min-w-0 min-h-11 bg-white dark:bg-[#142238] border border-[var(--border-default)] rounded-[8px] px-3.5 py-2.5 text-xs text-[var(--text-primary)] outline-none focus:border-[#142238] dark:focus:border-[#365671] font-medium"
                    >
                      <option value="Spouse" className="dark:bg-[#142238]">Spouse</option>
                      <option value="Child" className="dark:bg-[#142238]">Child</option>
                      <option value="Parent" className="dark:bg-[#142238]">Parent</option>
                      <option value="Sibling" className="dark:bg-[#142238]">Sibling</option>
                      <option value="Other" className="dark:bg-[#142238]">Other</option>
                    </select>
                    </div>
                    <div className="min-w-0">
                      <label htmlFor="family-phone" className="mb-1 block text-xs font-medium">Mobile number (optional)</label>
                    <input id="family-phone"
                      type="tel"
                      placeholder="Mobile Number (Optional)"
                      value={memberPhone}
                      onChange={e => setMemberPhone(normalizeIndianMobile(e.target.value))}
                      className="w-full min-w-0 min-h-11 bg-white dark:bg-[#142238] border border-[var(--border-default)] rounded-[8px] px-3.5 py-2.5 text-xs text-[var(--text-primary)] placeholder:text-[#4d6374]/60 dark:placeholder:text-[#b3cbd1]/40 outline-none focus:border-[#142238] dark:focus:border-[#365671]"
                    />
                    </div>
                    <div className="min-w-0">
                      <label htmlFor="family-email" className="mb-1 block text-xs font-medium">Email address (optional)</label>
                    <input id="family-email"
                      type="email"
                      placeholder="Email Address (Optional)"
                      value={memberEmail}
                      onChange={e => setMemberEmail(e.target.value)}
                      className="w-full min-w-0 min-h-11 bg-white dark:bg-[#142238] border border-[var(--border-default)] rounded-[8px] px-3.5 py-2.5 text-xs text-[var(--text-primary)] placeholder:text-[#4d6374]/60 dark:placeholder:text-[#b3cbd1]/40 outline-none focus:border-[#142238] dark:focus:border-[#365671]"
                    />
                    </div>
                  </div>
                  <div className="flex flex-wrap justify-end gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setShowAddMember(false)}
                      className="min-h-[44px] text-xs font-bold text-[var(--text-secondary)] hover:text-[#142238] dark:hover:text-[#f3f8f6] px-4 py-2 rounded-[8px] transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#213650]"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={addingMember || !memberName.trim()}
                      className="min-h-[44px] bg-[#142238] hover:bg-[#101c2f] dark:bg-[#365671] dark:hover:bg-[#406780] disabled:opacity-50 text-white font-bold text-xs px-5 py-2 rounded-[8px] transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#213650] focus-visible:ring-offset-2"
                    >
                      {addingMember ? "Adding..." : "Add to Family"}
                    </button>
                  </div>
                </motion.form>
              )}
            </AnimatePresence>

            {/* Member List */}
            <div className="space-y-2">
              <p className="text-[10px] font-bold text-[var(--text-secondary)] uppercase tracking-widest">
                Active Family Members
              </p>
              {family?.members && family.members.length > 0 ? (
                <div className="divide-y divide-[#b3c8ca]/60 dark:divide-[#4e697f] border border-[var(--border-default)] rounded-[10px] overflow-hidden bg-white/70 dark:bg-[#263d54]/70">
                  {family.members.map((m: any) => (
                    <div key={m._id} className="p-3 sm:p-4 flex items-start justify-between gap-2 hover:bg-[#f3f8f6] dark:hover:bg-[#2a425a] transition">
                      <div className="flex items-start gap-3 min-w-0 flex-1">
                        <div className="w-9 h-9 shrink-0 rounded-full bg-[#142238] dark:bg-[#365671] text-white flex items-center justify-center font-bold text-xs">
                          {m.name.charAt(0).toUpperCase()}
                        </div>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="text-sm font-bold break-words text-[var(--text-primary)]">{m.name}</p>
                            <span className="text-[9px] font-bold uppercase tracking-wider bg-[var(--surface-subtle)] text-[#142238] dark:text-[#91f2ce] border border-[var(--border-default)] px-2 py-0.5 rounded-[4px]">
                              {m.relation}
                            </span>
                          </div>
                          <p className="text-sm break-all text-[var(--text-secondary)]">
                            {m.phone ? `Phone: ${m.phone}` : m.email || "Family Member"}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        aria-label={`Remove ${m.name || "family member"}`}
                        onClick={() => handleRemoveMember(m._id)}
                        className="shrink-0 min-w-[44px] min-h-[44px] rounded-[6px] hover:bg-[#faebe8] dark:hover:bg-[#341814] text-[var(--text-secondary)] hover:text-[#a03226] dark:hover:text-[#ff9d89] flex items-center justify-center transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E34222]"
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-center py-8 border border-dashed border-[var(--border-default)] rounded-[10px] bg-white/50 dark:bg-[#263d54]/50">
                  <Users size={28} className="text-[#4d6374]/50 dark:text-[#b3cbd1]/40 mx-auto mb-2" />
                  <p className="text-xs font-bold text-[var(--text-primary)]">No family members added yet</p>
                  <p className="text-[10px] text-[var(--text-secondary)] mt-0.5">Add your children, spouse, or parents to share rides</p>
                </div>
              )}
            </div>
          </div>
        </motion.div>

        {/* 🔒 DPDP ACT, 2023 - PRIVACY & DATA ERASURE */}
        <motion.div
          initial={{ opacity: 0, y: 15 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.15 }}
          className="mt-6 sm:mt-8 bg-[var(--surface-raised)] rounded-[14px] border border-[var(--border-default)] overflow-hidden"
        >
          <div className="p-4 sm:p-8 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[#b3c8ca]/60 dark:border-[#4e697f]">
              <div className="flex items-start gap-3 min-w-0">
                <div className="w-12 h-12 rounded-[10px] bg-[var(--surface-raised)] border border-[var(--border-default)] text-[var(--text-primary)] flex items-center justify-center font-bold shrink-0">
                  <ShieldCheck size={22} />
                </div>
                <div>
                  <h3 className="text-base sm:text-lg font-bold text-[var(--text-primary)] leading-tight">
                    Data Privacy & Account Erasure
                  </h3>
                  <p className="text-xs text-[var(--text-secondary)] font-medium mt-0.5">
                    Exercise your statutory rights under Section 12 of the Digital Personal Data Protection Act, 2023
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  setDeleteError(null);
                  setDeleteSuccess(false);
                  setShowDeleteModal(true);
                }}
                className="min-h-[44px] inline-flex items-center justify-center gap-2 text-xs font-bold text-[#a03226] dark:text-[#ff9d89] bg-[#faebe8] dark:bg-[#341814] hover:bg-[#faebe8]/80 dark:hover:bg-[#341814]/80 border border-[#E34222]/30 dark:border-[#E06A50]/40 px-4 py-2.5 rounded-[8px] transition w-full sm:w-auto cursor-pointer"
              >
                <Trash2 size={14} /> Request Account Deletion
              </button>
            </div>

            <div className="grid sm:grid-cols-2 gap-3 text-xs text-[var(--text-secondary)]">
              <div className="p-3 bg-white/70 dark:bg-[#263d54]/70 rounded-[8px] border border-[var(--border-default)]">
                <span className="font-bold text-[var(--text-primary)] block mb-0.5">Instant Identity Scrubbing:</span>
                Your name, phone number, login credentials, and saved addresses are immediately anonymized.
              </div>
              <div className="p-3 bg-white/70 dark:bg-[#263d54]/70 rounded-[8px] border border-[var(--border-default)]">
                <span className="font-bold text-[var(--text-primary)] block mb-0.5">Statutory Retention:</span>
                Past trip logs and tax receipts are archived in anonymized form for statutory audit periods under Motor Vehicle Guidelines.
              </div>
            </div>
          </div>

          {/* 🚪 SIGN OUT ACTION CARD */}
          <div className="bg-[var(--surface-raised)] rounded-[12px] border border-[var(--border-default)] p-4 sm:p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-[#faebe8] dark:bg-[#341814] text-[#a03226] dark:text-[#ff9d89] flex items-center justify-center shrink-0">
                <LogOut size={18} />
              </div>
              <div>
                <h3 className="text-sm sm:text-base font-bold text-[var(--text-primary)]">
                  Sign Out of Jaatri
                </h3>
                <p className="text-xs text-[var(--text-secondary)]">
                  Securely sign out of your account on this device.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={handleSignOut}
              disabled={isSigningOut}
              className="w-full sm:w-auto min-h-11 px-5 py-2.5 rounded-[8px] bg-red-600 hover:bg-red-700 text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition cursor-pointer disabled:opacity-50 shadow-xs"
            >
              {isSigningOut ? (
                <>
                  <Loader2 size={15} className="motion-safe:animate-spin" />
                  <span>Signing out...</span>
                </>
              ) : (
                <>
                  <LogOut size={15} />
                  <span>Sign Out</span>
                </>
              )}
            </button>
            {signOutError && <p role="alert" className="mt-2 text-sm text-[var(--text-secondary)]">{signOutError}</p>}
          </div>
        </motion.div>
        </>
        )}

        {/* 🗑️ ACCOUNT DELETION CONFIRMATION MODAL */}
        {showDeleteModal && (
          <AccessibleDialog labelledBy="profile-delete-title" onClose={() => setShowDeleteModal(false)}
            className="fixed inset-0 m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-1.5rem)] max-w-md overflow-y-auto rounded-[16px] border border-[var(--border-interactive)] bg-[var(--surface-raised)] p-5 text-[var(--text-primary)] shadow-2xl backdrop:bg-black/70 sm:p-7">
                <div className="flex items-center justify-between pb-4 border-b border-[#b3c8ca]/60 dark:border-[#4e697f] mb-4">
                  <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 rounded-[8px] bg-rose-100 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 flex items-center justify-center">
                      <Trash2 size={20} />
                    </div>
                    <div>
                      <h2 id="profile-delete-title" data-dialog-heading tabIndex={-1} className="text-base font-bold text-[var(--text-primary)] leading-tight">
                        Confirm Account Erasure
                      </h2>
                      <p className="text-[11px] text-[var(--text-secondary)] font-semibold">
                        Permanent Action under DPDP Act, 2023
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    aria-label="Close delete account dialog"
                    onClick={() => setShowDeleteModal(false)}
                    className="min-w-[44px] min-h-[44px] rounded-[6px] bg-[var(--surface-raised)] text-[var(--text-primary)] border border-[var(--border-default)] hover:bg-[#e8f2ef] dark:hover:bg-[#2a425a] flex items-center justify-center transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#213650]"
                  >
                    <X size={16} />
                  </button>
                </div>

                {deleteError && (
                  <div className="mb-4 p-3 rounded-[8px] bg-[#faebe8] dark:bg-[#341814] border border-[#E34222]/30 dark:border-[#E06A50]/40 text-[#a03226] dark:text-[#ff9d89] text-xs flex items-start gap-2">
                    <AlertCircle size={15} className="shrink-0 text-[#a03226] dark:text-[#ff9d89] mt-0.5" />
                    <span role="alert">{deleteError}</span>
                  </div>
                )}

                {deleteSuccess ? (
                  <div role="status" className="text-center py-4 space-y-3">
                    <div className="w-12 h-12 rounded-full bg-emerald-100 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mx-auto">
                      <CheckCircle2 size={28} />
                    </div>
                    <h4 className="text-sm font-bold text-[var(--text-primary)]">Account Erased Successfully</h4>
                    <p className="text-xs text-[var(--text-secondary)]">
                      Your personal identifiers have been scrubbed. Redirecting you to home...
                    </p>
                  </div>
                ) : (
                  <div className="space-y-4">
                    <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                      Are you sure you want to delete your account? This action cannot be reversed.
                    </p>
                    <div className="p-3 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/60 rounded-[8px] text-xs text-amber-900 dark:text-amber-200 space-y-1">
                      <p className="font-bold flex items-center gap-1.5">
                        <AlertCircle size={14} className="text-amber-700 dark:text-amber-400" /> Accounting Prerequisites:
                      </p>
                      <ul className="list-disc list-inside text-[11px] text-amber-800 dark:text-amber-300 space-y-0.5 pl-1">
                        <li>No active or scheduled rides ongoing</li>
                        <li>No pending cancellation or platform dues</li>
                        <li>Zero wallet balance (withdraw balance first)</li>
                      </ul>
                    </div>

                    <div className="flex items-center gap-2 pt-2">
                      <button
                        type="button"
                        onClick={() => setShowDeleteModal(false)}
                        className="px-4 py-3 rounded-[8px] border border-[var(--border-default)] text-[var(--text-primary)] text-xs font-bold bg-[var(--surface-raised)] hover:bg-[#f3f8f6] dark:hover:bg-[#2a425a] transition cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={deletingAccount}
                        onClick={handleDeleteAccount}
                        className="flex-1 bg-rose-800 hover:bg-rose-900 disabled:opacity-50 text-white font-bold text-xs py-3 rounded-[8px] flex items-center justify-center gap-2 transition cursor-pointer"
                      >
                        {deletingAccount ? (
                          <>
                            <Loader2 size={15} className="motion-safe:animate-spin" />
                            Erasing Identifiers...
                          </>
                        ) : (
                          <>
                            <Trash2 size={15} />
                            Permanently Erase My Data
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                )}
          </AccessibleDialog>
        )}

      </main>

      <Footer />
    </div>
    </MotionConfig>
  );
}
