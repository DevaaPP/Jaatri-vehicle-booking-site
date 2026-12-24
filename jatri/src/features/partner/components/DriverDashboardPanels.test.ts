import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { DriverDutyPanel, DriverShiftOverview, DriverOfferFacts, DriverDisclosure } from "./DriverDashboardPanels";
import { PartnerWorkspaceNav } from "./PartnerWorkspace";
import { Wallet } from "lucide-react";

function duty(args: Partial<Parameters<typeof DriverDutyPanel>[0]> = {}) {
  return renderToStaticMarkup(createElement(DriverDutyPanel, { status: "ready", online: false, busy: false, blocked: false, awake: false, onToggle: vi.fn(), onRetry: vi.fn(), ...args }));
}
describe("driver dashboard duty UX", () => {
  it("does not invent an offline state before the status response", () => {
    const html = duty({ status: "loading" });
    expect(html).toContain("Checking availability");
    expect(html).not.toContain("You’re offline");
    expect(html).toContain('disabled=""');
  });
  it("shows retry for unconfirmed status, not a duty mutation", () => {
    const html = duty({ status: "error" });
    expect(html).toContain("Availability unknown");
    expect(html).toContain("Retry status check");
    expect(html).not.toContain("Go online");
  });
  it("makes duty primary and blocks going online when prerequisites fail", () => {
    expect(duty()).toContain("Go online");
    expect(duty({ blocked: true })).toContain('disabled=""');
    expect(duty({ blocked: true, online: true })).toContain("Go offline");
    expect(duty({ blocked: true, online: true })).not.toContain('disabled=""');
  });
  it("gives online drivers requests and immediate busy feedback", () => {
    const html = duty({ online: true, busy: true, awake: true });
    expect(html).toContain("Updating status");
    expect(html).toContain('href="/partner/pending-requests"');
    expect(html).toContain("Screen awake");
  });
});
describe("driver dashboard truthful data", () => {
  it("does not render 0 earnings or 5 stars for a failed load", () => {
    const html = renderToStaticMarkup(createElement(DriverShiftOverview, { summary: null, error: true }));
    expect(html).toContain("Data is unavailable");
    expect(html).not.toContain("₹0");
    expect(html).not.toContain("★");
    expect(html).not.toContain("Acceptance");
  });
  it("shows zero as a genuine zero and separates shares from withdrawable balance", () => {
    const summary = { todayEarnings: 0, todayTrips: 0, totalRatingsCount: 0, rating: 5, totalCompleted: 0 };
    const html = renderToStaticMarkup(createElement(DriverShiftOverview, { summary, error: false }));
    expect(html).toContain("₹0");
    expect(html).toContain("Not rated yet");
    expect(html).not.toContain("★");
    expect(html).toContain("not your withdrawable wallet balance");
    expect(html).toContain('href="/partner/wallet"');
  });
  it("offers show actual driver share including zero, no fabricated duration or 90% fallback", () => {
    const absent = renderToStaticMarkup(createElement(DriverOfferFacts, { offer: { fare: 100 } }));
    expect(absent).toContain("Not available");
    expect(absent).toContain("Unavailable");
    expect(absent).not.toContain("₹90");
    const zero = renderToStaticMarkup(createElement(DriverOfferFacts, { offer: { fare: 100, partnerAmount: 0, tripDurationMinutes: 8 } }));
    expect(zero).toContain("₹0");
    expect(zero).toContain("~8 min");
    expect(zero).not.toContain("Guaranteed");
  });
  it("optional preferences start collapsed instead of loading on every dashboard open", () => {
    const html = renderToStaticMarkup(createElement(DriverDisclosure, { title: "Preferences", description: "Optional", icon: Wallet, children: "Unopened detail" }));
    expect(html).toContain("<details");
    expect(html).toContain("Preferences");
    expect(html).not.toContain("Unopened detail");
  });
  it("keeps account/help accessible and desktop workspace links while mobile has its own bottom tabs", () => {
    const html = renderToStaticMarkup(createElement(PartnerWorkspaceNav, { current: "requests" }));
    for (const href of ["/account", "/help/requests", "/partner/active-ride", "/partner/pending-requests", "/partner/wallet", "/partner/bookings"]) expect(html).toContain(`href="${href}"`);
    expect(html).toContain('aria-current="page"');
    expect(html).toContain("md:hidden");
    expect(html).toContain("hidden flex-wrap items-center gap-1 md:flex");
  });
});
