"use client";

import { motion } from "framer-motion";
import { AlertCircle, XCircle } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslation } from "@/context/LanguageContext";
import CancellationReceiptCard from "./CancellationReceiptCard";
import type { CancellationReceipt } from "@/lib/cancellationReceipt";

interface RideFailedViewProps {
  booking: any;
  status: "cancelled" | "rejected" | "expired" | string;
  label: string;
  sublabel: string;
  initialReceipt?: CancellationReceipt | null;
}

export default function RideFailedView({
  booking,
  status,
  label,
  sublabel,
  initialReceipt,
}: RideFailedViewProps) {
  const router = useRouter();
  const { t } = useTranslation();
  const isExpired = status === "expired";
  const isNoDriver = status === "no_drivers_available" || status === "rejected";

  return (
    <motion.main tabIndex={-1}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.5 }}
      className="min-h-screen w-full bg-[var(--background)] flex flex-col items-center justify-center px-6 py-8"
    >
      <motion.div
        initial={{ scale: 0.5, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
        className="mb-6"
      >
        <div
          className={`w-24 h-24 rounded-full flex items-center justify-center ${
            isExpired || isNoDriver
              ? "bg-amber-500/10 border border-amber-500/20"
              : "bg-[#E34222]/10 border border-[#E34222]/20"
          }`}
        >
          <div
            className={`w-16 h-16 rounded-full flex items-center justify-center ${
              isExpired || isNoDriver ? "bg-amber-500/20" : "bg-[#E34222]/20"
            }`}
          >
            {isExpired || isNoDriver ? (
              <AlertCircle size={36} className="text-amber-600 dark:text-amber-400" />
            ) : (
              <XCircle size={36} className="text-[#E34222] dark:text-[#E06A50]" />
            )}
          </div>
        </div>
      </motion.div>

      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.15, duration: 0.4 }}
        className="w-full max-w-sm text-center"
      >
        <h1 className="text-[var(--text-primary)] text-2xl font-black mb-1">{status === "cancelled" ? t("rideSearch.cancelled", "Booking Cancelled") : label}</h1>
        <p className="text-[var(--text-secondary)] text-xs mb-6">{status === "cancelled" ? t("rideSearch.cancelledBody", "Your ride request has been cancelled.") : sublabel}</p>

        {status === "cancelled" && (
          <div className="mb-6 space-y-3">
            {booking.cancellationReason && <p className="text-left text-sm text-[var(--text-secondary)]">{t("cancellationReceipt.reason", "Reason")}: {booking.cancellationReason}</p>}
            <CancellationReceiptCard key={String(booking._id)} bookingId={String(booking._id)} initialReceipt={initialReceipt} />
          </div>
        )}

        {/* Route recap */}
        <div className="bg-[var(--surface-raised)] border border-[var(--border-default)] rounded-[14px] overflow-hidden mb-6 text-left">
          <div className="flex gap-3 p-4 border-b border-[var(--border-default)]">
            <div className="flex flex-col items-center flex-shrink-0 pt-1">
              <div className="w-2.5 h-2.5 rounded-full bg-[#142238] dark:bg-[#365671]" />
              <div className="w-px bg-[#b3c8ca] dark:bg-[#435e76] mt-1" style={{ height: 18 }} />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-[10px] font-bold text-[var(--text-secondary)] uppercase tracking-wider mb-0.5">Pickup</p>
              <p className="text-xs text-[var(--text-primary)] leading-snug break-words">{booking.pickupAddress || "—"}</p>
            </div>
          </div>

          <div className="flex gap-3 p-4">
            <div className="flex-shrink-0 pt-1">
              <div className="w-2.5 h-2.5 rounded-sm bg-[#E34222] dark:bg-[#E06A50]" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-[10px] font-bold text-[var(--text-secondary)] uppercase tracking-wider mb-0.5">Drop</p>
              <p className="text-xs text-[var(--text-primary)] leading-snug break-words">{booking.dropAddress || "—"}</p>
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={() => router.push("/book")}
          className="w-full bg-[#142238] hover:bg-[#101c2f] dark:bg-[#365671] dark:hover:bg-[#406780] text-white font-bold py-3.5 rounded-[8px] text-xs transition-colors cursor-pointer"
        >
          {t("rideSearch.bookAgain", "Book Again")}
        </button>
      </motion.div>
    </motion.main>
  );
}
