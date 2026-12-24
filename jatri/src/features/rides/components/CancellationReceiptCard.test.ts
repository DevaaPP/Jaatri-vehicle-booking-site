import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { parseCancellationReceipt } from "@/lib/cancellationReceipt";
import CancellationReceiptCard from "./CancellationReceiptCard";

describe("cancellation receipt", () => {
  const sample = { cancellationFee: 28, walletDeducted: 10, refundAmount: 0, outstandingAccrued: 18, confirmedAt: "2026-12-24T12:00:00Z" };
  it("only accepts complete, nonnegative settlement records", () => {
    expect(parseCancellationReceipt(sample)).toMatchObject({ ...sample, confirmedAt: "2026-12-24T12:00:00.000Z" });
    expect(parseCancellationReceipt({ ...sample, refundAmount: undefined })).toBeNull();
    expect(parseCancellationReceipt({ ...sample, cancellationFee: -1 })).toBeNull();
    expect(parseCancellationReceipt({ ...sample, confirmedAt: "" })).toBeNull();
  });
  it("shows the final fee, deduction, refund, outstanding balance and trip reference", () => {
    const html = renderToStaticMarkup(createElement(CancellationReceiptCard, { bookingId: "abcdef123456", initialReceipt: sample }));
    for (const text of ["Cancellation fee", "Wallet deduction", "Refund to wallet", "Outstanding amount added", "₹28.00", "₹10.00", "₹0.00", "₹18.00", "EF123456"]) expect(html).toContain(text);
  });
  it("never assumes zero when a receipt is missing", () => {
    const html = renderToStaticMarkup(createElement(CancellationReceiptCard, { bookingId: "abcdef123456" }));
    expect(html).toContain("Checking settlement");
    expect(html).not.toContain("₹0");
    expect(html).not.toContain("Settlement confirmed");
  });
});
