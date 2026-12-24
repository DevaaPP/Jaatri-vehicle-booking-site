"use client";

import React, { useRef } from "react";
import { X, Printer } from "lucide-react";
import { motion } from "framer-motion";
import { itemizedFareReceipt } from "@/lib/fareReceipt";
import type { BookingDetailsData } from "./TripDetailsModal";

interface TripInvoiceModalProps {
  isOpen: boolean;
  onClose: () => void;
  booking: BookingDetailsData | null;
}

export default function TripInvoiceModal({
  isOpen,
  onClose,
  booking,
}: TripInvoiceModalProps) {
  const invoiceRef = useRef<HTMLDivElement>(null);

  if (!isOpen || !booking) return null;

  const invoiceNumber = `JA-RCPT-${booking._id.toUpperCase()}`;
  const invoiceDate = booking.createdAt
    ? new Date(booking.createdAt).toLocaleDateString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric",
      })
    : new Date().toLocaleDateString("en-IN");

  const coupon = booking.coupon;
  const recordedTax = booking.fareBreakdown?.taxes;
  const itemized = itemizedFareReceipt(booking.fareBreakdown);
  const grossFare = booking.fare || 0;
  const noCharge = ["cancelled", "expired", "rejected"].includes(booking.status);
  const receiptPaymentStatus = noCharge ? "No charge"
    : booking.paymentStatus === "paid" ? "Paid"
    : booking.paymentStatus === "cash" ? "Cash"
    : "Payment not confirmed";
  const driverName = booking.driver?.name || "Not recorded";
  const vehicleModel = booking.vehicle?.vehicleModel || "Not recorded";
  const vehicleNumber = booking.vehicle?.number || "Not recorded";

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 backdrop-blur-xs p-2 sm:p-4 overflow-y-auto">
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 15 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 15 }}
        className="w-full max-w-2xl bg-white rounded-[14px] shadow-2xl border border-[#DED7CA] dark:border-[#24483D] overflow-hidden flex flex-col my-auto max-h-[95vh]"
      >
        {/* Modal Controls Bar (Hidden during Print) */}
        <div className="print:hidden bg-[#123D32] dark:bg-[#061A16] border-b border-[#0D3027] dark:border-[#24483D] px-4 py-3 flex items-center justify-between text-white">
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-[#A3E635]" />
            <h3 className="text-xs sm:text-sm font-bold uppercase tracking-wider font-mono">
              Ride Receipt Preview • {invoiceNumber}
            </h3>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={handlePrint}
              className="bg-white hover:bg-[#F7F1E5] text-[#123D32] px-3 py-1.5 text-xs font-bold uppercase tracking-wider rounded-[8px] flex items-center gap-1.5 transition cursor-pointer shadow-xs"
            >
              <Printer size={13} />
              <span>Print / Save PDF</span>
            </button>
            <button
              onClick={onClose}
              className="w-10 h-10 sm:w-8 sm:h-8 rounded-[8px] bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition cursor-pointer"
              aria-label="Close"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Printable Invoice Container */}
        <div
          ref={invoiceRef}
          className="p-6 sm:p-8 bg-white overflow-y-auto font-sans text-zinc-900 printable-invoice select-text"
        >
          {/* Header */}
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 border-b-2 border-zinc-900 pb-5">
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xl sm:text-2xl font-black tracking-tight font-sans">
                  Jaatri
                </span>
                <span className="bg-zinc-950 text-white text-[9px] font-black uppercase px-1.5 py-0.5">
                  Mobility
                </span>
              </div>
            </div>

            <div className="sm:text-right">
              <span className="inline-block bg-zinc-100 border border-zinc-900 px-3 py-1 text-xs font-black uppercase tracking-wider text-zinc-950">
                RIDE RECEIPT
              </span>
              <p className="text-xs font-mono font-bold mt-2 text-zinc-900">
                Receipt No: {invoiceNumber}
              </p>
              <p className="text-xs text-zinc-600 mt-0.5">
                Date: {invoiceDate}
              </p>
            </div>
          </div>

          {/* Customer & Service Provider Details */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 py-4 border-b border-zinc-300 text-xs">
            <div>
              <p className="text-[10px] font-black uppercase tracking-wider text-zinc-500 mb-1">
                Billed To (Passenger)
              </p>
              <p className="font-bold text-zinc-900 text-sm">
                Registered Jaatri rider
              </p>
              <p className="text-zinc-600">
                Booking ID: <span className="font-mono font-semibold">{booking._id}</span>
              </p>
            </div>

            <div>
              <p className="text-[10px] font-black uppercase tracking-wider text-zinc-500 mb-1">
                Transport Service Provider
              </p>
              <p className="font-bold text-zinc-900 text-sm">
                {driverName}
              </p>
              <p className="text-zinc-600 mt-0.5">
                Vehicle: {vehicleModel}
              </p>
              <p className="text-zinc-600">
                Registration No: <span className="font-mono font-semibold">{vehicleNumber}</span>
              </p>
            </div>
          </div>

          {/* Journey Waypoints */}
          <div className="py-4 border-b border-zinc-300 text-xs space-y-2">
            <p className="text-[10px] font-black uppercase tracking-wider text-zinc-500">
              Trip Route Waypoints
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-zinc-50 p-3 border border-zinc-200">
              <div>
                <span className="text-[10px] font-bold text-emerald-700 uppercase">● Pickup Address</span>
                <p className="text-zinc-900 font-semibold mt-0.5 leading-snug">
                  {booking.pickupAddress}
                </p>
              </div>
              <div>
                <span className="text-[10px] font-bold text-zinc-900 uppercase">■ Drop-off Address</span>
                <p className="text-zinc-900 font-semibold mt-0.5 leading-snug">
                  {booking.dropAddress}
                </p>
              </div>
            </div>
            {booking.routeDistanceKm && (
              <p className="text-[11px] text-zinc-600 font-mono">
                Authoritative Road Distance: <span className="font-bold text-zinc-900">{booking.routeDistanceKm.toFixed(1)} km</span>
              </p>
            )}
          </div>

          {/* Itemized Fare Table */}
          <div className="py-4">
            {itemized ? (
              <table className="w-full text-xs text-left">
                <thead><tr className="border-b-2 border-zinc-900"><th scope="col" className="py-2">Recorded charges</th><th scope="col" className="py-2 text-right">Amount (₹)</th></tr></thead>
                <tbody className="divide-y divide-zinc-200">
                  {itemized.map(line => <tr key={line.label}><th scope="row" className="py-2 pr-3 font-normal">{line.label}</th><td className="py-2 whitespace-nowrap text-right tabular-nums">{line.amount < 0 ? "−" : ""}₹{Math.abs(line.amount).toFixed(2)}</td></tr>)}
                  {!noCharge && !!booking.tipAmount && <tr><th scope="row" className="py-2">Driver tip</th><td className="py-2 text-right">₹{booking.tipAmount.toFixed(2)}</td></tr>}
                </tbody>
                <tfoot><tr className="border-t-2 border-zinc-950 font-bold"><th scope="row" className="py-3">{noCharge ? "Trip status" : "Total booked fare"}</th><td className="py-3 text-right">{noCharge ? "No charge" : `₹${(grossFare + (booking.tipAmount ?? 0)).toFixed(2)}`}</td></tr></tfoot>
              </table>
            ) : coupon ? (
              <table className="w-full text-xs text-left">
                <thead>
                  <tr className="border-b-2 border-zinc-900 text-[10px] uppercase tracking-wider text-zinc-600">
                    <th scope="col" className="py-2">Description</th>
                    <th scope="col" className="py-2 text-right">Amount (₹)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-200">
                  <tr>
                    <th scope="row" className="py-2.5 font-semibold">Fare before coupon</th>
                    <td className="py-2.5 text-right tabular-nums">₹{coupon.originalTotal.toFixed(2)}</td>
                  </tr>
                  {typeof recordedTax === "number" && (
                    <tr className="text-zinc-600">
                      <th scope="row" className="py-2 font-normal">Tax included before coupon</th>
                      <td className="py-2 text-right tabular-nums">₹{recordedTax.toFixed(2)}</td>
                    </tr>
                  )}
                  <tr>
                    <th scope="row" className="py-2.5 pr-3 break-words font-semibold">
                      Coupon credit ({coupon.code})
                    </th>
                    <td className="whitespace-nowrap py-2.5 text-right tabular-nums">−₹{coupon.discountAmount.toFixed(2)}</td>
                  </tr>
                  {!noCharge && Boolean(booking.tipAmount) && (
                    <tr>
                      <th scope="row" className="py-2.5 font-normal">Driver tip</th>
                      <td className="py-2.5 text-right tabular-nums">₹{(booking.tipAmount ?? 0).toFixed(2)}</td>
                    </tr>
                  )}
                </tbody>
                <tfoot>
                  <tr className="border-t-2 border-zinc-950 font-bold text-sm">
                    <th scope="row" className="py-3">{noCharge ? "Trip status" : booking.tipAmount ? "Fare after coupon, including tip" : "Fare after coupon"}</th>
                    <td className="py-3 text-right tabular-nums">
                      {noCharge ? "No charge" : `₹${(grossFare + (booking.tipAmount ?? 0)).toFixed(2)}`}
                    </td>
                  </tr>
                </tfoot>
              </table>
            ) : (
              <table className="w-full text-xs text-left">
                <tbody>
                  {typeof recordedTax === "number" && <tr><th scope="row" className="py-2">Recorded tax included</th><td className="text-right">₹{recordedTax.toFixed(2)}</td></tr>}
                  {!noCharge && !!booking.tipAmount && <tr><th scope="row" className="py-2">Driver tip</th><td className="text-right">₹{booking.tipAmount.toFixed(2)}</td></tr>}
                </tbody>
                <tfoot><tr className="border-t-2 border-zinc-950 font-bold"><th scope="row" className="py-3">{noCharge ? "Trip status" : "Recorded booked fare"}</th><td className="py-3 text-right">{noCharge ? "No charge" : `₹${(grossFare + (booking.tipAmount ?? 0)).toFixed(2)}`}</td></tr></tfoot>
              </table>
            )}
          </div>

          {/* Payment Status & Declaration */}
          <div className="pt-4 border-t border-zinc-300 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 text-xs">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-wider text-zinc-500">
                Payment Mode
              </p>
              <p className="font-black text-zinc-900 uppercase">
                {receiptPaymentStatus}
              </p>
            </div>

          </div>
          <p className="mt-6 pt-4 border-t border-zinc-200 text-[10px] text-zinc-500">
            This ride receipt is not a GST e-invoice. Contact Jaatri support for documentation.
          </p>
        </div>
      </motion.div>
    </div>
  );
}
