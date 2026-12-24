"use client";

import { normalizeFareVehicle } from "@/lib/farePolicy";

import { motion } from "framer-motion";
import {
  Check,
  ArrowRight,
  Clock,
  IndianRupee,
  ImagePlus,
  AlertTriangle,
  Video,
  Loader2,
  Shield,
  Car,
  FileText,
  Landmark,
  RefreshCw,
  Truck,
  Bike,
  Camera,
  Wallet as WalletIcon,
  Headphones, ChevronRight, Trophy, ChartNoAxesColumn,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useRef, useCallback } from "react";
import { getSocket } from "@/lib/socket";
import axios from "axios";
import { useSelector, useDispatch } from "react-redux";
import { AppDispatch, RootState } from "@/redux/store";
import { setUserData } from "@/redux/userSlice";
import PartnerEarningsChart from "./PartnerEarningsChart";
import { DriverDutyPanel, DriverShiftOverview, DriverDisclosure, DriverOfferFacts, rupees, type DutyStatus } from "./DriverDashboardPanels";
import DriverWeeklyIncentiveCard from "./DriverWeeklyIncentiveCard";
import DriverPassengerPreferenceCard from "./DriverPassengerPreferenceCard";
import dynamic from "next/dynamic";
import { useTranslation } from "@/context/LanguageContext";
import { useWakeLock } from "@/shared/hooks/useWakeLock";
import { driverOfferDeadline, driverOfferExpired, driverOfferSecondsRemaining } from "@/lib/driverOfferTiming";
import AccessibleDialog from "@/shared/components/AccessibleDialog";
import { driverLocationPatch, isRecentDriverFix } from "@/lib/driverDashboardLocation";

const DriverLocationMap = dynamic(() => import("@/features/maps/components/DriverLocationMap"), { ssr: false });


/* ================= TYPES ================= */

type VendorStatus = "pending" | "approved" | "rejected";

type ReviewStatus = "pending" | "approved" | "rejected";

type VideoKycStatus =
  | "not_required"
  | "pending"
  | "in_progress"
  | "approved"
  | "rejected";

type PricingData = {
  baseFare?: number;
  pricePerKm?: number;
  waitingCharge?: number;
  imageUrl?: string;
  status?: ReviewStatus;
  rejectionReason?: string;
};

type Step = {
  id: number;
  title: string;
  route?: string;
};

/* ================= STEPS ================= */

const STEPS: Step[] = [
  { id: 1, title: "Vehicle", route: "/partner/onboard/vehicle" },
  { id: 2, title: "Documents", route: "/partner/onboard/documents" },
  { id: 3, title: "Bank", route: "/partner/onboard/bank" },
  { id: 4, title: "Doc Review" },
  { id: 5, title: "Video KYC" },
  { id: 6, title: "Vehicle Photo" },
  { id: 7, title: "Live" },
];

const TOTAL_STEPS = STEPS.length;

/* ================= DASHBOARD ================= */

export default function VendorDashboard({
  vendorStep,
  vendorStatus,
  videoKycStatus: propVideoKycStatus,
  initialPricing,
  initialUserData,
}: {
  vendorStep: number;
  vendorStatus: VendorStatus;
  videoKycStatus?: string;
  initialPricing?: PricingData | null;
  initialUserData?: any;
}) {
  const router = useRouter();
  const dispatch = useDispatch<AppDispatch>();
  const { userData } = useSelector(
    (state: RootState) => state.user
  );

  const currentUser = userData || initialUserData;

  useEffect(() => {
    if (initialUserData && !userData) {
      dispatch(setUserData(initialUserData));
    }
  }, [initialUserData, userData, dispatch]);

  const [showPricing, setShowPricing] = useState(false);
  const [pricing, setPricing] = useState<PricingData | null>(initialPricing || null);
  const [loadingPricing, setLoadingPricing] = useState(!initialPricing);
  const [startingKyc, setStartingKyc] = useState(false);
  const [kycError, setKycError] = useState("");
  const [kycStatusMessage, setKycStatusMessage] = useState("");

  const startDriverKyc = async () => {
    try {
      setStartingKyc(true);
      setKycError("");
      const res = await axios.post("/api/partner/video-kyc/start");
      if (res.data?.roomId) {
        router.push(`/video-kyc/${res.data.roomId}`);
      } else {
        setKycError("Couldn’t open the verification room. Try again.");
      }
    } catch (err: any) {
      setKycError(err?.response?.data?.message || "Couldn’t start video verification. Try again.");
    } finally {
      setStartingKyc(false);
    }
  };

  const requestKycAgain = async () => {
    if (startingKyc) return;
    try {
      setStartingKyc(true);
      setKycError("");
      setKycStatusMessage("");
      await axios.patch("/api/partner/video-kyc/request");
      const meRes = await axios.get("/api/me");
      if (meRes?.data) {
        dispatch(setUserData(meRes.data));
      }
      setKycStatusMessage("Verification requested. Check this page for updates.");
    } catch (err: any) {
      setKycError(err.response?.data?.message || "Couldn’t request video verification. Try again.");
    } finally {
      setStartingKyc(false);
    }
  };

  const videoKycStatus: VideoKycStatus =
    (propVideoKycStatus as any) ||
    currentUser?.videoKycStatus ||
    "not_required";

  const getActiveStep = () => {
    if (pricing?.status === "approved" || vendorStep >= 7) {
      return 7; // Live
    }

    if (vendorStep < 1) return 1;
    if (vendorStep < 2) return 2;
    if (vendorStep < 3) return 3;

    // Step 4: Documents under review by admin
    if (vendorStatus !== "approved" || vendorStep < 4) {
      return 4;
    }

    // Step 5: Video KYC
    if (videoKycStatus !== "approved" && videoKycStatus !== "not_required") {
      return 5;
    }

    // Step 6: Vehicle Photo & Review
    return 6;
  };

  const activeStep = getActiveStep();

  const progressPercent =
    ((activeStep - 1) / (TOTAL_STEPS - 1)) * 100;

  const roomId = currentUser?.videoKycRoomId;

  /* ================= LOAD PRICING ================= */

  useEffect(() => {
    axios
      .get("/api/partner/vehicle/pricing")
      .then((res) => {
        if (res.data?.pricing) {
          setPricing(res.data.pricing);
        }
      })
      .catch(() => {})
      .finally(() => setLoadingPricing(false));
  }, []);

  const isLive =
    activeStep === 7 ||
    vendorStep >= 7 ||
    (pricing?.status === "approved" && videoKycStatus === "approved");

  /* ================= BACKGROUND POLLING (AUTO REFRESH STEPS) ================= */

  useEffect(() => {
    const fetchSync = async () => {
      try {
        const [meRes, pricingRes] = await Promise.all([
          axios.get("/api/me", { headers: { "Cache-Control": "no-cache", Pragma: "no-cache" } }).catch(() => null),
          axios.get("/api/partner/vehicle/pricing", { headers: { "Cache-Control": "no-cache", Pragma: "no-cache" } }).catch(() => null),
        ]);

        if (meRes?.data) {
          dispatch(setUserData(meRes.data));
        }
        if (pricingRes?.data?.pricing) {
          setPricing(pricingRes.data.pricing);
        }
      } catch (e) {}
    };

    fetchSync();

    if (isLive) return;

    const interval = setInterval(fetchSync, 4000);
    return () => clearInterval(interval);
  }, [isLive, dispatch]);

  /* ================= NAVIGATION ================= */

  const goToStep = (step: Step) => {
    if (step.route && step.id <= activeStep) {
      router.push(step.route);
    } else if (step.id === 6 && activeStep === 6) {
      setShowPricing(true);
    }
  };

  /* ================= STATUS SECTION ================= */

  const renderStatus = () => {
    /* ===== STEP 1: VEHICLE DETAILS ===== */
    if (activeStep === 1) {
      return (
        <ActionCard
          icon={<Car size={24} />}
          title="Step 1: Vehicle Information"
          desc="Add your vehicle type, registration number, and model to begin partner onboarding."
          button="Enter Vehicle Details"
          onClick={() => router.push("/partner/onboard/vehicle")}
        />
      );
    }

    /* ===== STEP 2: DOCUMENTS UPLOAD ===== */
    if (activeStep === 2) {
      return (
        <ActionCard
          icon={<FileText size={24} />}
          title="Step 2: Upload Documents"
          desc="Upload your Driving License, Vehicle RC, and Aadhaar card for verification."
          button="Upload Documents"
          onClick={() => router.push("/partner/onboard/documents")}
        />
      );
    }

    /* ===== STEP 3: BANK DETAILS ===== */
    if (activeStep === 3) {
      return (
        <ActionCard
          icon={<Landmark size={24} />}
          title="Step 3: Bank Account & Payouts"
          desc="Provide your bank account details or UPI ID for direct trip payouts and earnings."
          button="Enter Bank Details"
          onClick={() => router.push("/partner/onboard/bank")}
        />
      );
    }

    /* ===== STEP 4: DOCUMENT REVIEW REJECTED ===== */
    if (activeStep === 4 && vendorStatus === "rejected") {
      return (
        <RejectionCard
          title="Documents Rejected"
          reason={currentUser?.vendorRejectionReason || "Some documents could not be verified."}
          actionLabel="Update Documents"
          onAction={() =>
            router.push("/partner/onboard/documents")
          }
        />
      );
    }

    /* ===== STEP 4: DOCUMENT REVIEW PENDING ===== */
    if (activeStep === 4) {
      return (
        <StatusCard
          icon={<Clock size={20} />}
          title="Documents Under Review"
          desc="Admin is reviewing your documents. Once approved, you will proceed to Video KYC."
        />
      );
    }

    /* ===== STEP 5: VIDEO KYC STEP ===== */
    if (activeStep === 5) {
      if (videoKycStatus === "approved") {
        return (
          <StatusCard
            icon={<Check size={20} />}
            title="Video KYC Approved"
            desc="Your identity is verified! Please proceed to upload your vehicle photograph."
          />
        );
      }

      if (videoKycStatus === "rejected") {
        return (
          <RejectionCard
            title="Video KYC Rejected"
            reason={currentUser?.videoKycRejectionReason || "Verification call could not be completed."}
            actionLabel="Request Again"
            onAction={requestKycAgain}
            loading={startingKyc}
          />
        );
      }

      if (videoKycStatus === "in_progress" && roomId) {
        return (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            className="bg-[var(--surface-raised)] text-[var(--text-primary)] rounded-[14px] p-6 sm:p-8 flex flex-col sm:flex-row items-center justify-between gap-6 border border-[var(--border-default)] font-sans"
          >
            <div className="flex items-center gap-4">
              <div className="w-12 h-12 rounded-[10px] bg-[var(--midnight)] dark:bg-[#263b56] text-[var(--ice)] flex items-center justify-center shrink-0">
                <Video size={24} />
              </div>
              <div>
                <span className="text-[10px] font-bold text-[var(--midnight)] dark:text-emerald-400">Live Call Session Ready</span>
                <h2 className="text-xl sm:text-2xl font-sans font-bold mt-0.5 tracking-tight">Video KYC Verification Active</h2>
                <p className="text-xs text-[var(--text-secondary)] mt-1 font-medium">Verification room is established. Connect now to finalize identity verification.</p>
              </div>
            </div>
            <button
              onClick={() => router.push(`/video-kyc/${roomId}`)}
              className="w-full sm:w-auto px-6 py-3 bg-[var(--action-bg)] hover:opacity-90 text-[var(--action-fg)] text-xs font-semibold rounded-[8px] transition-colors shrink-0 flex items-center justify-center gap-2 cursor-pointer "
            >
              <Video size={16} /> Join Video KYC Call
            </button>
          </motion.div>
        );
      }

      return (
        <ActionCard
          icon={<Video size={22} />}
          title="Step 5: Live Video KYC Verification"
          desc="Your documents are approved. Initiate live verification call to authenticate facial biometrics."
          button={startingKyc ? "Connecting..." : "Start Video KYC"}
          onClick={startDriverKyc}
          loading={startingKyc}
        />
      );
    }

    /* ===== STEP 6: VEHICLE PHOTO & REVIEW ===== */
    if (activeStep === 6) {
      if (pricing?.status === "pending") {
        return (
          <StatusCard
            icon={<Clock size={20} />}
            title="Vehicle Under Review"
            desc="Statutory vehicle exterior inspection photograph is undergoing administrative review."
          />
        );
      }

      if (pricing?.status === "rejected") {
        return (
          <RejectionCard
            title="Vehicle Photo Rejected"
            reason={pricing?.rejectionReason || "Please upload a clearer vehicle exterior photo."}
            actionLabel="Re-upload Vehicle Photo"
            onAction={() => setShowPricing(true)}
          />
        );
      }

      return (
        <ActionCard
          icon={<ImagePlus size={22} />}
          title="Step 6: Upload Vehicle Photo"
          desc="Your Video KYC is verified. Upload a clear photograph of vehicle exterior to complete onboarding."
          button="Upload Vehicle Photo"
          onClick={() => setShowPricing(true)}
        />
      );
    }

    /* ===== STEP 7: LIVE ===== */
    if (activeStep === 7) {
      return (
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          className="bg-[var(--surface-raised)] text-[var(--text-primary)] rounded-[14px] p-8 sm:p-10 border border-[var(--border-default)] font-sans"
        >
          <div className="flex items-center gap-2 mb-2">
            <span className="w-2 h-2 rounded-full bg-emerald-500 inline-block" />
            <span className="text-[10px] text-[var(--midnight)] dark:text-emerald-400 font-bold">
              Verification Approved
            </span>
          </div>
          <h2 className="text-2xl sm:text-3xl font-sans font-bold tracking-tight">
            Partner Account Activated
          </h2>
          <p className="text-xs text-[var(--text-secondary)] mt-1 max-w-md font-medium">
            All identity credentials and statutory vehicle inspections are verified. You can now toggle online duty and receive ride assignments.
          </p>

          <button
            onClick={() => router.push("/partner/bookings")}
            className="mt-6 bg-[var(--action-bg)] hover:opacity-90 text-[var(--action-fg)] px-6 py-3 rounded-[8px] text-xs font-semibold flex items-center gap-2 transition-colors cursor-pointer "
          >
            Access Dispatch Orders <ArrowRight size={15} />
          </button>
        </motion.div>
      );
    }

    return null;
  };

  /* ================= UI ================= */

  if (isLive) {
    return (
      <LiveVendorDashboard
        userData={currentUser}
        pricing={pricing}
        setShowPricing={setShowPricing}
        showPricing={showPricing}
      />
    );
  }

  /* Guard against flash while pricing is loading for onboarded or nearly onboarded partners */
  if ((activeStep >= 6 || vendorStep >= 6) && loadingPricing && !initialPricing) {
    return (
      <section className="min-h-screen bg-[var(--background)] pt-[4.75rem] md:pt-28 pb-10 px-4 md:px-8 font-sans transition-colors">
        <div className="max-w-7xl mx-auto space-y-6 motion-safe:animate-pulse">
          <div className="h-8 bg-[var(--surface-raised)] rounded-[8px] w-48 border border-[var(--border-default)]" />
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="h-40 bg-[var(--surface-raised)] rounded-[12px] border border-[var(--border-default)]" />
            <div className="h-40 bg-[var(--surface-raised)] rounded-[12px] border border-[var(--border-default)]" />
            <div className="h-40 bg-[var(--surface-raised)] rounded-[12px] border border-[var(--border-default)]" />
          </div>
          <div className="h-80 bg-[var(--surface-raised)] rounded-[12px] border border-[var(--border-default)]" />
        </div>
      </section>
    );
  }

  return (
    <section className="bg-[var(--background)] px-4 sm:px-6 pt-[4.75rem] md:pt-28 pb-8 font-sans transition-colors">
      <div className="max-w-7xl mx-auto space-y-6 sm:space-y-8">
        <div className="flex justify-end"><Link href="/help/requests" className="inline-flex min-h-11 items-center rounded-lg px-3 text-sm font-semibold underline underline-offset-4">Help centre</Link></div>

        <div className="border-b border-[var(--border-default)] pb-5">
          <div className="flex items-center gap-2 mb-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[var(--midnight)] dark:bg-[#263b56] inline-block" />
            <span className="text-[10px] font-bold text-[var(--accent-ink)]">
              Partner Verification
            </span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold font-sans text-[var(--text-primary)] tracking-tight">
            Set up your driver account
          </h1>
          <p className="text-[var(--text-secondary)] text-xs sm:text-sm mt-1">
            Complete compliance onboarding to activate live dispatch and receive bookings.
          </p>
        </div>

        <section aria-labelledby="driver-progress-title" className="space-y-3 rounded-xl border border-[var(--border-default)] bg-[var(--surface-raised)] p-4 sm:p-6">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="driver-progress-title" className="font-semibold">Driver setup progress</h2>
            <p className="text-sm text-[var(--text-secondary)]">Step {activeStep} of {TOTAL_STEPS}: {STEPS[activeStep - 1]?.title}</p>
          </div>
          <div aria-hidden="true" className="h-1.5 overflow-hidden rounded-full bg-[var(--surface-subtle)]">
            <div className="h-full rounded-full bg-[var(--accent-ink)]" style={{ width: `${progressPercent}%` }} />
          </div>
          <details>
            <summary className="min-h-11 cursor-pointer px-1 py-3 text-sm font-semibold text-[var(--text-primary)]">View setup steps</summary>
            <ol className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {STEPS.map((step) => {
                const completed = activeStep > step.id;
                const current = activeStep === step.id;
                const canVisit = (step.route && step.id <= activeStep) || (step.id === 6 && current);
                const state = completed ? "Complete" : current ? "Current step" : "Not started";
                return (
                  <li key={step.id} aria-current={current ? "step" : undefined} className="min-w-0">
                    {canVisit ? (
                      <button type="button" onClick={() => goToStep(step)}
                        className="flex min-h-11 w-full flex-wrap items-center justify-between gap-x-3 rounded-lg border border-[var(--border-interactive)] px-3 py-2 text-left text-sm font-medium text-[var(--text-primary)]">
                        {step.title}<span className="text-xs text-[var(--text-secondary)]">{state}</span>
                      </button>
                    ) : (
                      <span className="flex min-h-11 flex-wrap items-center justify-between gap-x-3 px-3 py-2 text-sm text-[var(--text-secondary)]">
                        {step.title}<span className="text-xs">{state}</span>
                      </span>
                    )}
                  </li>
                );
              })}
            </ol>
          </details>
        </section>

        <p role="status" className={kycStatusMessage ? "text-sm" : "sr-only"}>{startingKyc ? "Updating video verification…" : kycStatusMessage}</p>
        {kycError && <p role="alert" className="text-sm text-[#992f22] dark:text-[#ffab9c]">{kycError}</p>}
        {renderStatus()}
      </div>

      <PricingModal
        open={showPricing}
        onClose={() => setShowPricing(false)}
        pricing={pricing}
        isLive={isLive}
        onSaved={(newPricing: any, newUserData: any) => {
          if (newPricing) setPricing(newPricing);
          if (newUserData) dispatch(setUserData(newUserData));
        }}
      />
    </section>
  );
}

/* ================= PRICING MODAL ================= */

function PricingModal({ open, onClose, pricing, isLive, onSaved }: any){
  const [image, setImage] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [selectedType, setSelectedType] = useState<string>(pricing?.type || "car");
  const [loading, setLoading] = useState(false);
  const [saveError, setSaveError] = useState("");


  const FLEET_CATEGORIES = [
    { id: "car", label: "Jaatri Premier (Sedan / Cab)" },
    { id: "mini", label: "Jaatri Mini (Hatchback)" },
    { id: "priority", label: "Jaatri XL Priority (SUV)" },
    { id: "auto", label: "Jaatri Auto (3-Wheeler)" },
    { id: "e-rickshaw", label: "Jaatri Toto (E-Rickshaw)" },
    { id: "bike", label: "Jaatri Moto (Motorcycle)" },
    { id: "scooty", label: "Jaatri Scooty (Scooter)" },
    { id: "loading", label: "Jaatri Express Mini (Cargo)" },
    { id: "truck", label: "Jaatri City Truck (Freight)" },
  ];

  const submitPricing = async () => {
    setSaveError("");
    const formData = new FormData();
    if (image) formData.append("image", image);
    if (selectedType) formData.append("type", selectedType);

    setLoading(true);
    try {
      if (isLive) {
        await axios.patch("/api/partner/vehicle/pricing/edit", formData);
      } else {
        await axios.post("/api/partner/vehicle/pricing", formData);
      }
      onClose();
      const [pricingRes, meRes] = await Promise.all([
        axios.get("/api/partner/vehicle/pricing").catch(() => null),
        axios.get("/api/me").catch(() => null),
      ]);
      if (onSaved) {
        onSaved(pricingRes?.data?.pricing, meRes?.data);
      }
    } catch (err: any) {
      setSaveError(err?.response?.data?.message || "Couldn’t save your vehicle details. Try again.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!open) return;
    setSaveError("");
    setImage(null);
    if (pricing) {
      setPreview(pricing.imageUrl || null);
      if (pricing.type) setSelectedType(pricing.type);
    }
  }, [pricing, open]);

  if (!open) return null;
  return (
    <AccessibleDialog labelledBy="driver-fleet-title" onClose={() => { if (!loading) onClose(); }}
      className="m-auto max-h-[calc(100dvh_-_2rem)] w-[calc(100%_-_2rem)] max-w-lg overflow-y-auto rounded-[14px] border border-[var(--border-default)] bg-[var(--surface-raised)] p-4 font-sans text-[var(--text-primary)] backdrop:bg-black/60 sm:p-6">
            <div className="border-b border-[var(--border-default)] pb-4 mb-4">
              <span className="text-[10px] text-[var(--accent-ink)] font-bold">
                Vehicle Compliance & Fleet
              </span>
              <h2 id="driver-fleet-title" data-dialog-heading tabIndex={-1} className="mt-0.5 text-lg font-semibold tracking-tight">
                Update your vehicle details
              </h2>
            </div>

            <form onSubmit={(event) => { event.preventDefault(); if (!loading) void submitPricing(); }} className="space-y-4">
              <p className="sr-only" role="status">{loading ? "Saving vehicle details…" : ""}</p>
              {saveError && <p role="alert" className="text-sm text-[#992f22] dark:text-[#ffab9c]">{saveError}</p>}
              {/* Fleet Category Selector */}
              <div>
                <label htmlFor="driver-fleet-category" className="mb-1.5 block text-sm font-semibold">
                  Vehicle type
                </label>
                <select id="driver-fleet-category"
                  value={selectedType}
                  onChange={(e) => setSelectedType(e.target.value)}
                  className="min-h-11 w-full text-sm font-semibold p-2.5 bg-[var(--surface-raised)] border border-[var(--border-interactive)] rounded-[8px] text-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] focus:border-[var(--focus-ring)]"
                >
                  {FLEET_CATEGORIES.map((cat) => (
                    <option key={cat.id} value={cat.id} className="dark:bg-[#192940]">
                      {cat.label}
                    </option>
                  ))}
                </select>
                <p className="text-[10px] text-[var(--text-secondary)] mt-1 font-medium">
                  Ensure your vehicle matches the customer ride requests in your area.
                </p>
              </div>

              <div>
                <p id="driver-fleet-photo-label" className="mb-1.5 text-sm font-semibold">Vehicle exterior photo</p>
                <label className="has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-[var(--focus-ring)] relative h-40 border border-[var(--border-default)] rounded-[8px] bg-[var(--surface-raised)] flex items-center justify-center cursor-pointer hover:border-[var(--midnight)] dark:hover:border-[#263b56] transition-colors overflow-hidden">
                  {!preview ? (
                    <div className="flex flex-col items-center gap-1.5 text-[var(--text-secondary)]">
                      <ImagePlus size={26} className="text-[var(--accent-ink)]" />
                      <span className="text-[10px] font-semibold">Select Vehicle Photo</span>
                    </div>
                  ) : (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={preview}
                      alt="Vehicle preview"
                      className="absolute inset-0 w-full h-full object-cover"
                    />
                  )}

                  <input
                    className="sr-only"
                    aria-labelledby="driver-fleet-photo-label"
                    type="file"
                    accept="image/*"
                    onChange={(e) => {
                      if (e.target.files?.[0]) {
                        setImage(e.target.files[0]);
                        setPreview(
                          URL.createObjectURL(e.target.files[0])
                        );
                      }
                    }}
                  />
                </label>
              </div>

            <div className="mt-5 flex gap-3 border-t border-[var(--border-default)] pt-5">
              <button type="button"
                onClick={onClose}
                disabled={loading}
                className="min-h-11 flex-1 py-2.5 border border-[var(--border-default)] rounded-[8px] text-xs uppercase font-semibold text-[var(--text-primary)] bg-[var(--surface-subtle)] hover:bg-[#e4eeeb] dark:hover:bg-[#2b4160] transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={loading}
                className="min-h-11 flex-1 py-2.5 bg-[var(--action-bg)] hover:opacity-90 text-[var(--action-fg)] text-xs font-semibold rounded-[8px] transition-colors flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer "
              >
                {loading ? "Saving…" : "Save vehicle details"}
              </button>
            </div>
            </form>
    </AccessibleDialog>
  );
}

/* ================= SMALL COMPONENTS ================= */

/* ================= STATUS CARD ================= */

function StatusCard({ icon, title, desc }: any) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      className="
        bg-[var(--surface-raised)]
        rounded-[12px] 
        border border-[var(--border-default)]
        p-5 sm:p-7 

        flex 
        flex-col sm:flex-row 
        gap-4 sm:gap-5
        items-start sm:items-center
      "
    >
      <div className="bg-[var(--midnight)] dark:bg-[#263b56] text-[var(--ice)] p-3 rounded-[8px] shrink-0 tabular-nums">
        {icon}
      </div>

      <div className="flex-1">
        <h3 className="text-base sm:text-lg font-bold font-sans text-[var(--text-primary)] tracking-tight">
          {title}
        </h3>
        <p className="text-[var(--text-secondary)] text-xs sm:text-sm mt-1 font-medium font-body">
          {desc}
        </p>
      </div>
    </motion.div>
  );
}


/* ================= ACTION CARD ================= */

function ActionCard({ icon, title, desc, button, onClick, loading }: any) {
  return (
    <div
      className="
        bg-[var(--surface-raised)]
        rounded-[12px] 
        border border-[var(--border-default)]
        p-5 sm:p-7 

        flex 
        flex-col sm:flex-row 
        justify-between 
        items-start sm:items-center 
        gap-5
      "
    >
      <div className="flex items-center gap-4">
        <div className="bg-[var(--midnight)] dark:bg-[#263b56] text-[var(--ice)] p-3 rounded-[8px] shrink-0 tabular-nums">
          {icon}
        </div>

        <div>
          <h3 className="text-base sm:text-lg font-bold font-sans text-[var(--text-primary)] tracking-tight">
            {title}
          </h3>
          {desc && (
            <p className="text-[var(--text-secondary)] text-xs sm:text-sm mt-1 font-medium font-body">
              {desc}
            </p>
          )}
        </div>
      </div>

      <button type="button"
        disabled={loading}
        onClick={onClick}
        className="
          min-h-11 w-full sm:w-auto
          bg-[var(--midnight)] hover:bg-[#0d192b]
          dark:bg-[#263b56] dark:hover:bg-[#354b66]
          text-[var(--ice)]
          px-6 
          py-2.5 
          rounded-[8px] 
          text-xs 
          font-semibold
          transition-colors 

          cursor-pointer
        "
      >
        {button}
      </button>
    </div>
  );
}


/* ================= REJECTION CARD ================= */

function RejectionCard({
  title,
  reason,
  actionLabel,
  onAction,
  loading,
}: any) {
  return (
    <div
      className="
        bg-red-50/80 dark:bg-red-950/30 
        border border-red-200 dark:border-red-900/50 
        rounded-[12px] 
        p-5 sm:p-7 
        space-y-4
      "
    >
      <div className="flex items-center gap-2 text-[#992f22] dark:text-[#ffab9c] font-bold text-xs ">
        <AlertTriangle size={16} />
        {title}
      </div>

      <div className="bg-[var(--surface-subtle)] border border-red-200 dark:border-red-900/50 rounded-[8px] p-3.5 text-xs sm:text-sm font-medium text-[var(--text-primary)]">
        {reason || "No specification provided"}
      </div>

      {onAction && (
        <button
          type="button"
          disabled={loading}
          onClick={onAction}
          className="
            min-h-11 w-full sm:w-auto
            px-6 
            py-2.5 
            bg-[#992f22] hover:bg-[#782718]
            text-[var(--ice)]
            rounded-[8px] 
            text-xs font-semibold
            transition-colors

            cursor-pointer
          "
        >
          {loading ? "Requesting…" : actionLabel || "Retry"}
        </button>
      )}
    </div>
  );
}


function PriceInput({ label, value, onChange }: any) {
  return (
    <div>
      <p className="text-xs font-semibold text-[var(--text-secondary)] mb-1">{label}</p>
      <div className="flex items-center gap-2 border border-[var(--border-default)] rounded-[8px] px-3.5 py-2.5 bg-[var(--surface-raised)] text-[var(--text-primary)]">
        <IndianRupee size={15} className="text-[var(--accent-ink)]" />
        <input
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="w-full outline-none bg-transparent text-sm tabular-nums font-bold"
        />
      </div>
    </div>
  );
}

const finiteFare = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);

function LiveVendorDashboard({ userData, pricing, setShowPricing, showPricing }: any) {
  const router = useRouter();
  const dispatch = useDispatch<AppDispatch>();
  const { t } = useTranslation();
  const [isOnline, setIsOnline] = useState(false);
  const onlineRef = useRef(false);
  const dutyChangeRef = useRef(false);
  const dutyVersionRef = useRef(0);
  const dutyKnownRef = useRef(false);
  const locationWriteRef = useRef(false);
  const [dutyStatus, setDutyStatus] = useState<DutyStatus>("loading");
  const [accountRestricted, setAccountRestricted] = useState(false);
  const [criticalExpiry, setCriticalExpiry] = useState(false);
  const [statusCooldownUntil, setStatusCooldownUntil] = useState<string | null>(null);
  const [availabilityError, setAvailabilityError] = useState("");
  const [profileError, setProfileError] = useState("");
  // Keep mobile screen awake while driver is online on duty
  const { isLocked: isWakeLockActive } = useWakeLock(isOnline);
  const [coords, setCoords] = useState<{ latitude: number; longitude: number } | null>(null);
  const [loading, setLoading] = useState(false);
  const [isLocating, setIsLocating] = useState(false);
  const [lastDeviceFix, setLastDeviceFix] = useState<number | null>(null);
  const [locationError, setLocationError] = useState("");
  const [pendingRequest, setPendingRequest] = useState<any | null>(null);
  const [requestCountdown, setRequestCountdown] = useState(30);
  const requestInFlight = useRef(false);
  const [requestError, setRequestError] = useState("");

  const pendingOfferId = pendingRequest?._id;
  const h3Deadline = driverOfferDeadline(pendingRequest);
  useEffect(() => {
    setRequestError("");
    if (!pendingOfferId) return;
    const deadline = h3Deadline ?? Date.now() + 30_000;
    let interval: ReturnType<typeof setInterval>;
    const tick = () => {
      const value = driverOfferSecondsRemaining(deadline);
      setRequestCountdown(value);
      if (value === 0) {
        clearInterval(interval);
        if (h3Deadline === null && !requestInFlight.current) setPendingRequest(null);
      }
    };
    interval = setInterval(tick, 250);
    tick();
    return () => clearInterval(interval);
  }, [pendingOfferId, h3Deadline]);
  const [processingAction, setProcessingAction] = useState<string | null>(null);
  const [rates, setRates] = useState<any>(null);
  const [profilePicture, setProfilePicture] = useState<string | null>(userData?.profilePicture || null);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const photoInputRef = useRef<HTMLInputElement>(null);
  const lastLocationSyncRef = useRef<{ time: number; lat: number; lng: number }>({ time: 0, lat: 0, lng: 0 });

  const handleProfilePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      setUploadingPhoto(true);
      setProfileError("");
      const formData = new FormData();
      formData.append("profilePicture", file);
      const res = await axios.post("/api/partner/profile-picture", formData);
      if (res.data?.success && res.data?.profilePicture) {
        setProfilePicture(res.data.profilePicture);
        if (userData) {
          dispatch(setUserData({ ...userData, profilePicture: res.data.profilePicture }));
        }
      }
    } catch (err: any) {
      setProfileError(err?.response?.data?.message || "Couldn’t upload your profile photo. Try again.");
    } finally {
      setUploadingPhoto(false);
      e.target.value = "";
    }
  };

  const vType = normalizeFareVehicle(pricing?.type);
  const cfg = (vType && rates && rates[vType]) || null;
  useEffect(() => {
    axios.get("/api/vehicles/pricing").then(res => {
      if (res.data.success && !res.data.estimateOnly) setRates(res.data.rates);
    }).catch(() => {});
  }, []);

  const [shiftSummary, setShiftSummary] = useState<any>(null);
  const [shiftError, setShiftError] = useState(false);
  const [recentTrips, setRecentTrips] = useState<any[]>([]);
  const [expiryAlerts, setExpiryAlerts] = useState<any[]>([]);
  const [platformDues, setPlatformDues] = useState<number>(0);
  const [maxAllowedPlatformDues, setMaxAllowedPlatformDues] = useState<number>(300);
  const [isDebtBlocked, setIsDebtBlocked] = useState<boolean>(false);

  const fetchShiftSummary = async () => {
    const version = dutyVersionRef.current;
    try {
      const res = await axios.get("/api/partner/shift-summary", {
        headers: { "Cache-Control": "no-cache", Pragma: "no-cache" },
      });
      if (res.data.success) {
        setShiftSummary(res.data.shift);
        setShiftError(false);
        // A summary that began before a newer duty action must not roll its
        // confirmed availability back. Server-driven cooldown/offline changes
        // are reflected by fresh summaries.
        if (dutyKnownRef.current && version === dutyVersionRef.current && !dutyChangeRef.current && typeof res.data.isOnline === "boolean") {
          onlineRef.current = res.data.isOnline;
          setIsOnline(res.data.isOnline);
        }
        if (res.data.recentTrips) {
          setRecentTrips(res.data.recentTrips);
        }
      } else setShiftError(true);
    } catch (err) {
      setShiftError(true);
      console.error("Failed to load shift summary:", err);
    }
  };

  const fetchPendingRequest = async () => {
    try {
      const res = await axios.get("/api/partner/bookings/pending", {
        headers: { "Cache-Control": "no-cache", Pragma: "no-cache" },
      });
      if (requestInFlight.current) return;
      const nextOffer = res.data?.bookings?.find((offer: { offerExpiresAt?: number }) => !driverOfferExpired(offer));
      if (nextOffer) {
        setPendingRequest(nextOffer);
      } else {
        // Only clear if the current request is older than 45 seconds or already resolved
        setPendingRequest((prev: any) => {
          if (!prev) return null;
          if (driverOfferDeadline(prev) !== null) return prev;
          const age = prev.createdAt ? Date.now() - new Date(prev.createdAt).getTime() : 0;
          if (age > 45000) return null;
          return prev;
        });
      }
    } catch (err) {
      console.error("Failed to fetch pending requests:", err);
    }
  };

  const playChime = () => {
    try {
      const ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.type = "sine";
      osc.frequency.setValueAtTime(587.33, ctx.currentTime);
      osc.frequency.setValueAtTime(880, ctx.currentTime + 0.12);
      gain.gain.setValueAtTime(0.3, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.35);
      osc.start(ctx.currentTime);
      osc.stop(ctx.currentTime + 0.35);
    } catch {}
  };

  useEffect(() => {
    // 1. Check if there is an active booking on mount
    const checkActiveRide = () => {
      axios.get("/api/partner/bookings/active", {
        headers: { "Cache-Control": "no-cache", Pragma: "no-cache" },
      })
        .then((res) => {
          if (res.data && res.data._id) {
            router.push("/partner/active-ride");
          }
        })
        .catch(() => {});
    };

    checkActiveRide();

    // 2. Check for pending requests and shift summary on mount
    fetchPendingRequest();
    fetchShiftSummary();

    // ðŸ” Fast polling fallback every 2 seconds ensures instant notification even on slow networks
    const interval = setInterval(() => {
      checkActiveRide();
      fetchPendingRequest();
    }, 2000);
    const summaryInterval = setInterval(fetchShiftSummary, 15000);

    // 3. Setup socket listener for incoming requests
    const activeUserId = userData?._id ? String(userData._id) : undefined;
    const socket = getSocket(activeUserId ? { userId: activeUserId } : undefined);

    const handleConnect = () => {
      fetchPendingRequest();
      checkActiveRide();
      fetchShiftSummary();
    };
    socket.on("connect", handleConnect);

    const handleNewBooking = (booking: any) => {
      if (requestInFlight.current || driverOfferExpired(booking)) return;
      setPendingRequest(booking);
      playChime();
    };

    const handleNewScheduledBooking = (booking: any) => {
      if (requestInFlight.current) return;
      setPendingRequest(booking);
      playChime();
    };

    const handleBookingUpdated = (data: any) => {
      if (requestInFlight.current) return;
      setPendingRequest((prev: any) => {
        if (prev && prev._id === data.bookingId) {
          return null;
        }
        return prev;
      });
      fetchPendingRequest();
      checkActiveRide();
      fetchShiftSummary();
    };

    socket.on("new-booking", handleNewBooking);
    socket.on("new-scheduled-booking", handleNewScheduledBooking);
    socket.on("booking-updated", handleBookingUpdated);

    return () => {
      clearInterval(interval);
      clearInterval(summaryInterval);
      socket.off("connect", handleConnect);
      socket.off("new-booking", handleNewBooking);
      socket.off("new-scheduled-booking", handleNewScheduledBooking);
      socket.off("booking-updated", handleBookingUpdated);
    };
  }, [userData?._id]);

  const handleRequestAction = async (bookingId: string, action: "accept" | "reject") => {
    if (requestInFlight.current || driverOfferExpired(pendingRequest)) return;
    requestInFlight.current = true;
    setRequestError("");
    try {
      setProcessingAction(action);
      const response = await axios.post(`/api/booking/${bookingId}/${action}`, undefined, { timeout: 12_000 });
      if (response.data?.success !== true) throw new Error("Offer response not confirmed");
      setPendingRequest(null);
      if (action === "accept") router.push("/partner/active-ride");
    } catch {
      setRequestError(action === "accept"
        ? "Couldn’t confirm acceptance. Check Active ride before accepting again."
        : "Couldn’t confirm that the offer was declined. Check Ride requests for the latest status.");
    } finally {
      requestInFlight.current = false;
      setProcessingAction(null);
    }
  };


  const fetchDutyStatus = useCallback(async () => {
    const version = ++dutyVersionRef.current;
    dutyKnownRef.current = false;
    setDutyStatus("loading");
    try {
      const res = await axios.get("/api/partner/status", {
        headers: { "Cache-Control": "no-cache", Pragma: "no-cache" },
      });
      if (version !== dutyVersionRef.current) return;
      const data = res.data;
      if (data?.success !== true || typeof data.isOnline !== "boolean") throw new Error("Unknown availability");
      onlineRef.current = data.isOnline;
      setIsOnline(data.isOnline);
      if (data.location?.coordinates) {
        const [longitude, latitude] = data.location.coordinates;
        if (Number.isFinite(latitude) && Number.isFinite(longitude)) setCoords(prev => prev ?? { latitude, longitude });
      }
      setProfilePicture(data.profilePicture || null);
      setExpiryAlerts(Array.isArray(data.expiryAlerts) ? data.expiryAlerts : []);
      setAccountRestricted(data.isVendorBlocked === true || data.vendorStatus !== "approved");
      setCriticalExpiry(data.hasCriticalExpiry === true);
      setStatusCooldownUntil(data.dispatchBlockedUntil || null);
      if (typeof data.platformDues === "number") setPlatformDues(data.platformDues);
      if (typeof data.maxAllowedPlatformDues === "number") setMaxAllowedPlatformDues(data.maxAllowedPlatformDues);
      setIsDebtBlocked(data.isDebtBlocked === true);
      dutyKnownRef.current = true;
      setDutyStatus("ready");
    } catch {
      if (version !== dutyVersionRef.current) return;
      onlineRef.current = false;
      setDutyStatus("error");
    }
  }, []);

  useEffect(() => { void fetchDutyStatus(); }, [fetchDutyStatus]);

  const cooldownUntil = shiftSummary?.dispatchBlockedUntil ?? statusCooldownUntil;
  const cooldownActive = Boolean(cooldownUntil && new Date(cooldownUntil).getTime() > Date.now());
  const dutyBlocked = accountRestricted || criticalExpiry || isDebtBlocked || cooldownActive || !profilePicture;

  // A GPS fix describes the device, not a delivery acknowledgement. Only
  // publish new locations while on duty, never replay stored coordinates.
  const recordDeviceFix = useCallback((position: GeolocationPosition, publish = true) => {
    const { latitude, longitude } = position.coords;
    if (!isRecentDriverFix(position)) { setLocationError("No recent GPS fix. Refresh location to try again."); return; }
    setCoords({ latitude, longitude });
    setLastDeviceFix(position.timestamp);
    setLocationError("");
    const payload = driverLocationPatch(position, publish && onlineRef.current, dutyChangeRef.current);
    if (!payload || !dutyKnownRef.current) return;
    const now = Date.now();
    const last = lastLocationSyncRef.current;
    const moved = Math.abs(latitude - last.lat) > 0.0001 || Math.abs(longitude - last.lng) > 0.0001;
    if (now - last.time < 8000 && !moved) return;
    lastLocationSyncRef.current = { time: now, lat: latitude, lng: longitude };
    // Do not reassert isOnline on position updates: a delayed GPS write must not go online again.
    if (!locationWriteRef.current) {
      locationWriteRef.current = true;
      axios.patch("/api/partner/status", payload, { timeout: 8000 })
        .catch(() => { if (onlineRef.current) setLocationError("Couldn’t send the latest location. Check your connection."); })
        .finally(() => { locationWriteRef.current = false; });
    }
    const socket = getSocket();
    if (userData?._id) socket.emit("identity", userData._id);
    socket.emit("update-location", { userId: userData?._id, latitude, longitude });
  }, [userData?._id]);

  const readDevicePosition = useCallback(async (): Promise<GeolocationPosition> => {
    if (typeof navigator === "undefined" || !navigator.geolocation) throw new Error("Location access is unavailable.");
    const getPosition = (options: PositionOptions) => new Promise<GeolocationPosition>((resolve, reject) =>
      navigator.geolocation.getCurrentPosition(resolve, reject, options));
    try {
      return await getPosition({ enableHighAccuracy: true, timeout: 6000, maximumAge: 5000 });
    } catch {
      return await getPosition({ enableHighAccuracy: false, timeout: 8000, maximumAge: 5000 });
    }
  }, []);

  const syncDriverLocation = useCallback(async () => {
    setIsLocating(true);
    setLocationError("");
    try {
      recordDeviceFix(await readDevicePosition(), dutyStatus === "ready" && !dutyBlocked);
    } catch {
      setLocationError("Location unavailable. Check location permission and try again.");
    } finally {
      setIsLocating(false);
    }
  }, [readDevicePosition, recordDeviceFix, dutyStatus, dutyBlocked]);

  // One dashboard watch/heartbeat while confirmed online. Offline drivers may
  // explicitly refresh the local map but their coordinates are not published.
  useEffect(() => {
    if (dutyStatus !== "ready" || !isOnline || dutyBlocked || typeof navigator === "undefined" || !navigator.geolocation) return;
    let alive = true;
    const onPosition = (pos: GeolocationPosition) => { if (alive) recordDeviceFix(pos); };
    const onError = () => { if (alive) setLocationError("Location unavailable. Check location permission and connection."); };
    const watcher = navigator.geolocation.watchPosition(onPosition, onError, { enableHighAccuracy: true, timeout: 10000, maximumAge: 3000 });
    const heartbeat = setInterval(() => navigator.geolocation.getCurrentPosition(onPosition, onError, { enableHighAccuracy: true, timeout: 8000, maximumAge: 5000 }), 15000);
    return () => { alive = false; navigator.geolocation.clearWatch(watcher); clearInterval(heartbeat); };
  }, [dutyStatus, isOnline, dutyBlocked, recordDeviceFix]);

  const handleToggleOnline = async () => {
    if (dutyChangeRef.current || dutyStatus !== "ready" || (dutyBlocked && !isOnline)) return;
    dutyChangeRef.current = true;
    dutyVersionRef.current += 1;
    setLoading(true);
    setAvailabilityError("");
    const nextOnline = !isOnline;
    try {
      const updatePayload: { isOnline: boolean; latitude?: number; longitude?: number } = { isOnline: nextOnline };
      if (nextOnline) {
        // Obtain a real, recent device fix before requesting online duty.
        let position: GeolocationPosition;
        try { position = await readDevicePosition(); }
        catch { setAvailabilityError("Allow location access and try going online again."); return; }
        const { latitude, longitude } = position.coords;
        if (!isRecentDriverFix(position)) {
          setAvailabilityError("Couldn’t get a recent GPS fix. Try again in a location with better reception.");
          return;
        }
        recordDeviceFix(position, false);
        updatePayload.latitude = latitude;
        updatePayload.longitude = longitude;
      }
      const res = await axios.patch("/api/partner/status", updatePayload, { timeout: 12_000 });
      if (res.data?.success !== true || typeof res.data.isOnline !== "boolean") throw new Error("Status not confirmed");
      onlineRef.current = res.data.isOnline;
      setIsOnline(res.data.isOnline);
      if (res.data.isOnline && updatePayload.latitude !== undefined && updatePayload.longitude !== undefined) {
        const socket = getSocket();
        if (userData?._id) socket.emit("identity", userData._id);
        socket.emit("update-location", { userId: userData?._id, latitude: updatePayload.latitude, longitude: updatePayload.longitude });
      }
      void fetchShiftSummary();
    } catch (err: any) {
      if (err?.response?.data?.errorCode === "EXCESSIVE_PLATFORM_DUES") {
        setIsDebtBlocked(true);
        if (typeof err.response.data.platformDues === "number") setPlatformDues(err.response.data.platformDues);
      }
      setAvailabilityError(err?.response?.data?.error || err?.response?.data?.message || "Couldn’t confirm your duty status. Check it before trying again.");
      if (!err?.response || err.response.status >= 500) { onlineRef.current = false; dutyKnownRef.current = false; setDutyStatus("error"); }
    } finally {
      dutyChangeRef.current = false;
      setLoading(false);
    }
  };

  return (
    <section className="min-w-0 bg-[var(--background)] px-4 pb-8 pt-[4.75rem] text-[var(--text-primary)] sm:px-6 md:pt-28">
      <div className="mx-auto max-w-6xl space-y-5 sm:space-y-6">
        <header className="flex min-w-0 items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <div className="relative size-14 shrink-0 overflow-hidden rounded-full bg-[var(--midnight)] text-[var(--ice)] sm:size-16">
              {profilePicture ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={profilePicture} alt="" className="size-full object-cover" />
              ) : <span aria-hidden="true" className="grid size-full place-items-center text-xl font-bold">{userData?.name?.trim().charAt(0).toUpperCase() || "J"}</span>}
              <input ref={photoInputRef} type="file" accept="image/*" capture="user" className="hidden" onChange={handleProfilePhotoUpload} />
            </div>
            <div className="min-w-0">
              <h1 className="break-words text-xl font-bold leading-snug tracking-tight sm:text-2xl">{userData?.name || t("driverHome.workspace", "Driver workspace")}</h1>
              <p className="mt-0.5 text-sm text-[var(--text-secondary)]">{t("driverHome.workspace", "Driver workspace")}</p>
            </div>
          </div>
          <Link href="/help/requests" aria-label={t("driverHome.help", "Driver help centre")} className="grid size-12 shrink-0 place-items-center rounded-xl bg-[var(--surface-raised)] text-[var(--accent-ink)] hover:bg-[var(--surface-subtle)]"><Headphones size={23} aria-hidden="true" /></Link>
        </header>

        <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)] lg:items-start">
          <div className="min-w-0 space-y-3">
            <DriverDutyPanel status={dutyStatus} online={isOnline} busy={loading} blocked={dutyBlocked}
              error={availabilityError} awake={isWakeLockActive} onToggle={handleToggleOnline}
              onRetry={() => { setAvailabilityError(""); void fetchDutyStatus(); }} />
            {(dutyStatus === "ready" && (dutyBlocked || expiryAlerts.length > 0)) || profileError ? (
              <section aria-labelledby="driver-attention-title" className="min-w-0 rounded-2xl bg-[var(--surface-raised)] p-4">
                <h2 id="driver-attention-title" className="flex items-center gap-2 font-bold"><AlertTriangle size={20} className="shrink-0 text-[var(--accent-vermilion)]" aria-hidden="true" /> Action required</h2>
                <div className="mt-2 divide-y divide-[var(--border-subtle)]">
                  {accountRestricted && <div className="py-3"><p className="font-semibold">Account restricted or pending review</p><p className="mt-1 text-sm text-[var(--text-secondary)]">Contact support to check your eligibility.</p><Link href="/help/requests" className="inline-flex min-h-11 items-center text-sm font-semibold underline">Contact driver support</Link></div>}
                  {!profilePicture && dutyStatus === "ready" && <div className="py-3"><p className="font-semibold">Driver photo required</p><p className="mt-1 text-sm text-[var(--text-secondary)]">Upload a clear photo before going online.</p><button type="button" disabled={uploadingPhoto} onClick={() => photoInputRef.current?.click()} className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-[var(--accent-ink)] underline disabled:opacity-60"><Camera size={17} aria-hidden="true" />{uploadingPhoto ? t("driverHome.uploading", "Uploading…") : "Upload driver photo"}</button></div>}
                  {isDebtBlocked && <div className="py-3"><p className="font-semibold">Platform dues limit reached</p><p className="mt-1 text-sm text-[var(--text-secondary)]">{rupees(platformDues)} outstanding · limit {rupees(maxAllowedPlatformDues)}. Settle dues in Wallet to resume dispatch.</p><Link href="/partner/wallet" className="inline-flex min-h-11 items-center gap-1.5 font-semibold text-[var(--accent-ink)] underline"><WalletIcon size={17} aria-hidden="true" /> Settle dues</Link></div>}
                  {cooldownActive && <div className="py-3"><p className="font-semibold">Dispatch on cooldown</p><p className="mt-1 text-sm text-[var(--text-secondary)]">Until {new Date(cooldownUntil).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" })} IST.</p></div>}
                  {criticalExpiry && expiryAlerts.length === 0 && <div className="py-3"><p className="font-semibold">Document renewal required</p><Link href="/partner/onboard/documents" className="inline-flex min-h-11 items-center text-sm font-semibold underline">Review documents</Link></div>}
                  {expiryAlerts.map((alert: any, idx: number) => (
                    <div key={idx} className="py-3">
                      <p className="font-semibold">{alert.status === "expired" ? "Document expired" : "Renewal reminder"}{typeof alert.daysRemaining === "number" && alert.status !== "expired" ? ` · ${alert.daysRemaining} days left` : ""}</p>
                      <p className="mt-1 break-words text-sm text-[var(--text-secondary)]">{alert.message}</p>
                      <Link href="/partner/onboard/documents" className="inline-flex min-h-11 items-center text-sm font-semibold text-[var(--accent-ink)] underline">Renew document</Link>
                    </div>
                  ))}
                  {profileError && <p role="alert" className="py-3 text-sm text-[var(--accent-vermilion)]">{profileError}</p>}
                </div>
              </section>
            ) : null}
            <p role="status" className="sr-only">{uploadingPhoto ? "Uploading profile photo…" : ""}</p>
          </div>
          <section aria-labelledby="driver-location-title" className="min-w-0 overflow-hidden rounded-[20px] bg-[var(--surface-raised)] p-4 sm:p-5">
            <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <h2 id="driver-location-title" className="font-bold tracking-tight">Your vehicle location</h2>
                <p className="mt-0.5 text-sm text-[var(--text-secondary)]">{locationError ? "Location update interrupted" : lastDeviceFix !== null ? "Last device fix" : coords ? "Last saved location" : "No device fix yet"}</p>
              </div>
              <button type="button" disabled={isLocating} onClick={() => void syncDriverLocation()} aria-busy={isLocating} className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl bg-[var(--surface-subtle)] px-3 text-sm font-semibold text-[var(--accent-ink)] disabled:opacity-60">
                <RefreshCw size={16} aria-hidden="true" className={isLocating ? "motion-safe:animate-spin" : ""} /> {isLocating ? "Locating…" : "Refresh GPS"}
              </button>
            </div>
            <div className="relative mt-3 h-[clamp(13rem,32vw,23rem)] min-h-52 overflow-hidden rounded-xl border border-[var(--border-subtle)]">
              <DriverLocationMap coords={coords} vehicleType={vType} />
            </div>
            <p role="status" className="mt-3 break-words text-xs leading-relaxed text-[var(--text-secondary)]">
              {locationError || (lastDeviceFix !== null ? `Device fix at ${new Date(lastDeviceFix).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", second: "2-digit", timeZone: "Asia/Kolkata" })} IST. ` : "Map may show the last saved position. ")}
              {dutyStatus !== "ready" ? "Duty status unconfirmed; GPS refresh stays on this device." : isOnline && !dutyBlocked ? "Keep the app open for location updates." : "GPS refresh stays on this device."}
            </p>
          </section>
        </div>

        <DriverShiftOverview summary={shiftSummary} error={shiftError} />

        <section aria-labelledby="driver-recent-title" className="min-w-0 rounded-[20px] bg-[var(--surface-raised)] p-4 sm:p-6">
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
            <h2 id="driver-recent-title" className="text-lg font-bold tracking-tight">Recent trips</h2>
            <Link href="/partner/bookings" className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-[var(--accent-ink)] hover:underline">Trip history <ChevronRight size={17} aria-hidden="true" /></Link>
          </div>
          {!shiftSummary ? <p className="py-4 text-sm text-[var(--text-secondary)]">{shiftError ? "Couldn’t load recent trips." : "Loading trips…"}</p> : recentTrips.length === 0 ? (
            <div className="mt-2 flex items-center gap-3 rounded-xl bg-[var(--surface)] p-4"><span className="grid size-11 shrink-0 place-items-center rounded-xl bg-[var(--surface-subtle)] text-[var(--accent-ink)]"><Car size={23} aria-hidden="true" /></span><div><p className="font-semibold">No trips yet</p><p className="mt-1 text-sm text-[var(--text-secondary)]">Your completed and cancelled trips will appear here.</p></div></div>
          ) : (
            <div className="divide-y divide-[var(--border-subtle)]">
              {recentTrips.slice(0, 3).map(trip => (
                <div key={trip.id} className="min-w-0 py-3.5">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <span className="text-xs font-semibold capitalize text-[var(--text-secondary)]">{String(trip.status || "Trip").replaceAll("_", " ")} {trip.createdAt && !isNaN(new Date(trip.createdAt).getTime()) ? ` · ${new Date(trip.createdAt).toLocaleDateString("en-IN", { month: "short", day: "numeric", timeZone: "Asia/Kolkata" })}` : ""}</span>
                    <span className="font-semibold tabular-nums">{trip.status === "completed" ? rupees(trip.partnerAmount) : "—"}</span>
                  </div>
                  <div className="mt-2 grid min-w-0 gap-1 text-sm">
                    <p className="flex min-w-0 items-start gap-2"><span aria-hidden="true" className="mt-1.5 size-2.5 shrink-0 rounded-full bg-[var(--accent-ink)]" /><span className="min-w-0 break-words text-[var(--text-secondary)]">{trip.pickupAddress || "Pickup unavailable"}</span></p>
                    <p className="flex min-w-0 items-start gap-2"><span aria-hidden="true" className="mt-1.5 size-2.5 shrink-0 rounded-sm border-2 border-[var(--accent-ink)]" /><span className="min-w-0 break-words font-medium">{trip.dropAddress || "Drop-off unavailable"}</span></p>
                  </div>
                  {trip.status === "cancelled" && trip.cancellationReason && <p className="mt-2 text-xs text-[var(--text-secondary)]">Cancelled: {trip.cancellationReason}</p>}
                  <p className="mt-1 text-xs text-[var(--text-secondary)]">{trip.status === "completed" ? t("driverHome.driverShare", "Driver share") : "Trip record"} · {finiteFare(trip.fare) ? `Fare ${rupees(trip.fare)}` : "Fare unavailable"}</p>
                </div>
              ))}
            </div>
          )}
        </section>

        <section aria-labelledby="driver-tools-heading" className="space-y-2.5">
          <h2 id="driver-tools-heading" className="px-1 text-lg font-bold tracking-tight">{t("driverHome.manageDrive", "Manage your drive")}</h2>
          <button type="button" onClick={() => setShowPricing(true)} className="flex min-h-16 w-full min-w-0 items-center gap-3 rounded-xl bg-[var(--surface-raised)] p-3.5 text-left hover:bg-[var(--surface-subtle)]">
            <span className="grid size-12 shrink-0 place-items-center overflow-hidden rounded-xl bg-[var(--surface-subtle)] text-[var(--accent-ink)]">
              {pricing?.imageUrl ? <img src={pricing.imageUrl} alt="" className="size-full object-cover" /> : vType === "bike" || vType === "scooty" ? <Bike size={24} aria-hidden="true" /> : vType === "loading" || vType === "truck" ? <Truck size={24} aria-hidden="true" /> : <Car size={24} aria-hidden="true" />}
            </span>
            <span className="min-w-0 flex-1"><span className="block font-semibold">{t("driverHome.vehiclePricing", "Vehicle & pricing")}</span><span className="mt-1 block break-words text-sm text-[var(--text-secondary)] capitalize">{vType || t("driverHome.vehicleUnavailable", "Vehicle type unavailable")} · {pricing?.status ? pricing.status : t("driverHome.reviewUnavailable", "Review status unavailable")}</span></span>
            <ChevronRight size={20} aria-hidden="true" className="shrink-0 text-[var(--text-muted)]" />
          </button>
          <DriverDisclosure title={t("driverHome.rates", "Fare rates")} description={t("driverHome.ratesDetail", "See the configured vehicle fare schedule")} icon={IndianRupee}>
            {cfg ? <dl className="grid grid-cols-2 gap-3 text-sm">
              <div><dt className="text-[var(--text-secondary)]">Base fare (first {cfg.baseIncludedKm} km)</dt><dd className="font-semibold">{rupees(cfg.baseFare)}</dd></div>
              <div><dt className="text-[var(--text-secondary)]">{t("driverHome.extraDistance", "Extra distance")}</dt><dd className="font-semibold">{rupees(cfg.pricePerKm)}/km</dd></div>
              <div><dt className="text-[var(--text-secondary)]">{t("driverHome.travelTime", "Travel time")}</dt><dd className="font-semibold">{rupees(cfg.durationRatePerMinute)}/min</dd></div>
              <div><dt className="text-[var(--text-secondary)]">{t("driverHome.multiplier", "Demand multiplier")}</dt><dd className="font-semibold">{cfg.multiplier}×</dd></div>
            </dl> : <p className="text-sm text-[var(--text-secondary)]">{t("driverHome.noRates", "Rate schedule not available. Review the quoted driver share on each ride offer.")}</p>}
          </DriverDisclosure>
          <DriverDisclosure title={t("driverHome.earningsTrends", "Earnings trends")} description={t("driverHome.lastSeven", "Review your last 7 days")} icon={ChartNoAxesColumn}><PartnerEarningsChart /></DriverDisclosure>
          <DriverDisclosure title={t("driverHome.incentives", "Weekly incentives")} description={t("driverHome.incentiveDetail", "Check your eligible rewards")} icon={Trophy}><DriverWeeklyIncentiveCard /></DriverDisclosure>
          <DriverDisclosure title={t("driverHome.preferences", "Passenger preferences")} description={t("driverHome.preferencesDetail", "Manage eligible passenger matching")} icon={Shield}><DriverPassengerPreferenceCard /></DriverDisclosure>
          <DriverDisclosure title={t("driverHome.documents", "Driver photo & documents")} description={t("driverHome.documentsDetail", "Update your verification information")} icon={FileText}>
            <div className="flex flex-wrap gap-2">
              <button type="button" disabled={uploadingPhoto} onClick={() => photoInputRef.current?.click()} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[var(--surface-subtle)] px-4 text-sm font-semibold disabled:opacity-60"><Camera size={17} aria-hidden="true" /> {uploadingPhoto ? t("driverHome.uploading", "Uploading…") : t("driverHome.updatePhoto", "Update photo")}</button>
              <Link href="/partner/onboard/documents" className="inline-flex min-h-11 items-center rounded-xl bg-[var(--surface-subtle)] px-4 text-sm font-semibold">{t("driverHome.manageDocuments", "Manage documents")}</Link>
              <Link href="/partner/onboard/bank" className="inline-flex min-h-11 items-center rounded-xl bg-[var(--surface-subtle)] px-4 text-sm font-semibold">{t("driverHome.bankDetails", "Bank details")}</Link>
            </div>
          </DriverDisclosure>
        </section>

        <PricingModal
          open={showPricing}
          onClose={() => setShowPricing(false)}
          pricing={pricing}
          isLive={true}
        />

        {/* ── New ride offer ── */}
        {pendingRequest && (
          <AccessibleDialog labelledBy="driver-dashboard-offer" onClose={() => {
            if (!requestInFlight.current) setPendingRequest(null);
          }} className="m-auto max-h-[calc(100dvh_-_2rem)] w-[calc(100%_-_2rem)] max-w-md overflow-y-auto rounded-[14px] border border-[var(--border-default)] bg-[var(--surface-raised)] text-[var(--text-primary)] backdrop:bg-black/85">
                {/* Header */}
                <div className="bg-[var(--midnight)] dark:bg-[#0d192b] px-4 sm:px-6 py-5 flex flex-wrap gap-2 items-center justify-between text-white border-b border-[#b8c7ca]/20 dark:border-[#536779]">
                  <div className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-amber-400 motion-safe:animate-pulse" />
                    <h2 id="driver-dashboard-offer" data-dialog-heading tabIndex={-1} className="font-bold text-base text-[var(--ice)]">{t("driver.incomingRequest", "Incoming Request")}</h2>
                  </div>
                  <div className="flex items-center gap-1.5 bg-white/10 dark:bg-black/30 px-3 py-1 rounded-[8px] text-xs font-semibold text-[var(--ice)]">
                    <Clock size={12} className={requestCountdown <= 5 ? "text-[#ffab9c] motion-safe:animate-pulse" : "text-amber-400"} />
                    <span aria-live="off" className={requestCountdown <= 5 ? "text-[#ffab9c] font-semibold" : "text-[var(--ice)]"}>{requestCountdown}s left</span>
                  </div>
                </div>

                <p className="sr-only" role="status">{requestCountdown <= 5 && requestCountdown > 0 ? t("driverHome.offerExpires", "Offer expires soon.") : ""}</p>
                {/* Ride Details */}
                <div className="space-y-4 p-4 sm:p-6">

                  {/* Women's Safety Ride Indicator */}
                  {pendingRequest.driverPreference === "woman" && (
                    <div className="bg-emerald-50 dark:bg-[#203f41] border border-emerald-200 dark:border-[#263b56] rounded-[10px] p-3 flex items-center gap-2.5 text-xs font-bold text-[var(--accent-ink)]">
                      <Shield size={18} className="text-[var(--accent-ink)] flex-shrink-0" />
                      <div>
                        <p className="uppercase tracking-wide text-[10px] font-semibold text-[var(--accent-ink)]">Women's Safety Ride</p>
                        <p className="text-[11px] font-medium text-[var(--text-primary)]">Passenger requested a verified woman driver</p>
                      </div>
                    </div>
                  )}
                  
                  {/* Locations */}
                  <div className="bg-[var(--background)] border border-[var(--border-default)] rounded-[12px] p-4 space-y-3">
                    <div className="flex gap-3 items-start">
                      <div className="flex flex-col items-center flex-shrink-0 pt-1">
                        <div className="w-2.5 h-2.5 rounded-full bg-[var(--midnight)] dark:bg-[var(--accent-mint)] border-2 border-white dark:border-[var(--midnight)] " />
                        <div className="w-px bg-[#b8c7ca] dark:bg-[#374d62] mt-1 h-8" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-[10px] font-bold text-[var(--text-secondary)] mb-0.5">{t("booking.pickup", "Pickup Location")}</p>
                        <p className="text-sm text-[var(--text-primary)] font-semibold leading-snug break-words">{pendingRequest.pickupAddress}</p>
                      </div>
                    </div>
                    <div className="flex gap-3 items-start">
                      <div className="flex-shrink-0 pt-1">
                        <div className="w-2.5 h-2.5 rounded-[2px] bg-[#992f22] dark:bg-[#ffab9c] border-2 border-white dark:border-[var(--midnight)] " />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-[10px] font-bold text-[var(--text-secondary)] mb-0.5">{t("booking.drop", "Drop Location")}</p>
                        <p className="text-sm text-[var(--text-primary)] font-semibold leading-snug break-words">{pendingRequest.dropAddress}</p>
                      </div>
                    </div>
                  </div>

                  <DriverOfferFacts offer={pendingRequest} />

                </div>

                {h3Deadline !== null && requestCountdown === 0 && !processingAction && <div className="mx-6 mb-3 text-sm">
                  <p role="status">{t("driverHome.offerExpired", "This offer has expired.")}</p>
                  <button type="button" className="min-h-11 font-semibold underline" onClick={() => setPendingRequest(null)}>{t("driverHome.dismissOffer", "Dismiss expired offer")}</button>
                </div>}
                {requestError && <div className="mx-6 mb-3 rounded-[8px] bg-[var(--surface-subtle)] p-3 text-sm">
                  <p role="alert">{requestError}</p>
                  <button type="button" onClick={() => router.push("/partner/active-ride")} className="min-h-11 font-semibold underline">{t("driverHome.checkActive", "Check active ride")}</button>
                  {requestCountdown === 0 && <button type="button" onClick={() => setPendingRequest(null)} className="ml-3 min-h-11 font-semibold underline">{t("driverHome.closeOffer", "Close offer")}</button>}
                </div>}
                {/* Actions */}
                <div className="px-4 pb-5 pt-2 border-t border-[var(--border-default)] flex gap-3">
                  <button
                    onClick={() => handleRequestAction(pendingRequest._id, "reject")}
                    disabled={processingAction !== null || requestCountdown === 0}
                    className="min-h-11 flex-1 border border-[var(--border-default)] bg-[var(--surface-subtle)] hover:bg-[#e4eeeb] dark:hover:bg-[#2b4160] text-[var(--text-primary)] py-3 rounded-[8px] text-xs font-bold active:scale-[0.98] transition-all disabled:opacity-40 cursor-pointer "
                  >
                    {processingAction === "reject" ? (
                      <span role="status">{t("driverHome.declining", "Declining…")}</span>
                    ) : (
                      t("driver.reject", "Decline")
                    )}
                  </button>
                  <button
                    onClick={() => handleRequestAction(pendingRequest._id, "accept")}
                    disabled={processingAction !== null || requestCountdown === 0}
                    className="flex-1 bg-[var(--action-bg)] hover:opacity-90 text-[var(--action-fg)] min-h-[48px] py-3.5 rounded-[8px] text-xs sm:text-sm font-bold active:scale-[0.98] transition-all disabled:opacity-40 cursor-pointer"
                  >
                    {processingAction === "accept" ? (
                      <span role="status">{t("driverHome.accepting", "Accepting…")}</span>
                    ) : (
                      t("driver.acceptRide", "Accept Ride")
                    )}
                  </button>
                </div>

          </AccessibleDialog>
        )}
      </div>
    </section>
  );
}
