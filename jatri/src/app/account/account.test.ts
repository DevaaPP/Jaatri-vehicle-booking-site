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
    state.session = { status: "authenticated", data: { user: { name: "Fixture Rider", role: "user" } } };
    const html = render();
    for (const href of ["/profile","/wallet","/settings"]) expect(html).toContain(`href="${href}"`);
    expect(html).not.toContain('href="/bookings"');
    expect(html).not.toContain('href="/book"');
    expect(html).toContain("Sign out");
  });
  it("keeps device settings accessible for guests and offers sign in without implying saved data sync", () => {
    const html = render();
    expect(html).toContain('href="/settings"');
    expect(html).toContain("Sign in to access your account");
    expect(html).not.toContain("Sign out");
  });
  it("gives drivers their own wallet, and staff their matching dashboard only", () => {
    state.session = { status: "authenticated", data: { user: { name: "Fixture Vendor", role: "vendor" } } };
    expect(render()).toContain('href="/partner/wallet"');
    expect(render()).not.toContain('href="/wallet"');
    state.session = { status: "authenticated", data: { user: { name: "Fixture Support", role: "support" } } };
    expect(render()).toContain('href="/support/dashboard"');
    expect(render()).not.toContain('href="/admin/dashboard"');
    expect(render()).not.toContain('href="/wallet"');
  });
});
