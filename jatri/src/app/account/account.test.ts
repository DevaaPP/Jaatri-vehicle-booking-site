import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import AccountPage from "./page";

const state = vi.hoisted(() => ({ session: { status: "unauthenticated", data: null } as any }));
vi.mock("next-auth/react", () => ({ useSession: () => state.session }));
vi.mock("@/shared/components/Nav", () => ({ default: () => null }));
vi.mock("@/shared/components/Footer", () => ({ default: () => null }));
vi.mock("@/features/auth/useSignInNavigation", () => ({ default: () => vi.fn() }));
vi.mock("@/shared/hooks/useSignOut", () => ({ useSignOut: () => ({ isSigningOut: false, signOutError: "", handleSignOut: vi.fn() }) }));

const render = () => renderToStaticMarkup(createElement(AccountPage));
beforeEach(() => { state.session = { status: "unauthenticated", data: null }; });
describe("Account destination page", () => {
  it("provides Profile, Wallet and Settings independently, with no trips links", () => {
    state.session = { status: "authenticated", data: { user: { id: "synthetic-rider", name: "Fixture Rider", role: "user" } } };
    const html = render();
    for (const href of ["/profile","/wallet","/settings"]) expect(html).toContain(`href="${href}"`);
    expect(html).not.toContain('href="/bookings"');
    expect(html).not.toContain('href="/book"');
    expect(html).toContain("Sign out");
    for (const href of ["/privacy", "/terms", "/cookies"]) expect(html).toContain(`href="${href}"`);
    for (const href of ["/help/requests", "/safety", "/referral", "/profile/student-verification"]) expect(html).toContain(`href="${href}"`);
    expect(html).toContain("View profile");
    expect(html).toContain("Your rider rating");
    expect(html).toContain("Loading rating…");
    expect(html).not.toContain("5.0");
    expect(html).not.toContain("₹");
  });
  it("keeps device settings accessible for guests and offers sign in without implying saved data sync", () => {
    const html = render();
    expect(html).toContain('href="/settings"');
    expect(html).toContain("Sign in to access your account");
    expect(html).not.toContain("Sign out");
    expect(html).not.toContain('href="/wallet"');
    expect(html).not.toContain('href="/profile"');
    expect(html).not.toContain("Your rider rating");
    expect(html).toContain('href="/contact"');
  });
  it("gives drivers their own wallet, and staff their matching dashboard only", () => {
    state.session = { status: "authenticated", data: { user: { name: "Fixture Vendor", role: "vendor" } } };
    expect(render()).toContain('href="/partner/wallet"');
    expect(render()).not.toContain('href="/wallet"');
    expect(render()).not.toContain('href="/referral"');
    expect(render()).not.toContain("Your rider rating");
    state.session = { status: "authenticated", data: { user: { name: "Fixture Support", role: "support" } } };
    expect(render()).toContain('href="/support/dashboard"');
    expect(render()).not.toContain('href="/admin/dashboard"');
    expect(render()).not.toContain('href="/wallet"');
  });
  it("does not flash signed-in data or account-changing actions during loading", () => {
    state.session = { status: "loading", data: { user: { name: "Stale identity", role: "user" } } };
    const html = render();
    expect(html).toContain("Loading account");
    expect(html).not.toContain("Stale identity");
    expect(html).not.toContain("Sign out");
    expect(html).not.toContain("Sign in to access");
    expect(html).not.toContain('href="/referral"');
  });
});
