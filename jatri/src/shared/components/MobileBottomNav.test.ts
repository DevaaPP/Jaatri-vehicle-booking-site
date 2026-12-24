import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import MobileBottomNav, { sculptedPillPath } from "./MobileBottomNav";
const state = vi.hoisted(() => ({
  path: "/account",
  status: "authenticated" as "authenticated" | "unauthenticated" | "loading",
  sessionUser: { role: "user" } as { role: string } | null,
  reduxUser: null as { role: string } | null,
}));
vi.mock("next/navigation", () => ({ usePathname: () => state.path }));
vi.mock("react-redux", () => ({ useSelector: () => state.reduxUser }));
vi.mock("next-auth/react", () => ({ useSession: () => ({ data: state.sessionUser ? { user: state.sessionUser } : null, status: state.status }) }));
vi.mock("@/context/LanguageContext", () => ({ useTranslation: () => ({ t: (_: string, fallback: string) => fallback }), LocalizedText: ({ fallback }: { fallback: string }) => fallback }));
const render = (path: string) => {
  state.path = path;
  return renderToStaticMarkup(createElement(MobileBottomNav));
};
const link = (html: string, href: string) => html.match(new RegExp(`<a[^>]*href="${href.replace("?", "\\?")}"[^>]*>.*?</a>`))?.[0] || "";
describe("mobile app navigation", () => {
  beforeEach(() => {
    state.status = "authenticated";
    state.sessionUser = { role: "user" };
    state.reduxUser = null;
  });
  it("shows Home, central Book and Explore for unauthenticated visitors", () => {
    state.status = "unauthenticated";
    state.sessionUser = null;
    const html = render("/");
    expect([...html.matchAll(/<a[^>]*href="([^"]+)"/g)].map(match => match[1])).toEqual(["/", "/book?fresh=true", "/explore"]);
    expect(html).toContain("grid-cols-3");
    expect(html).toContain("rounded-full");
    expect(html).toContain("h-[var(--mobile-tab-bar-clearance)]");
    expect(link(html, "/explore")).toContain("focus-visible:outline-2");
    expect(link(html, "/explore")).toContain("text-[var(--text-primary)]");
    expect(link(html, "/explore")).not.toContain("text-[var(--text-muted)]");
    expect(link(html, "/book?fresh=true")).toMatch(/<span[^>]+action-bg[^>]*>.*?<svg.*?Book<\/span><\/span>/);
    expect(link(html, "/")).toContain('aria-current="page"');
    expect(link(render("/fleet"), "/explore")).toContain('aria-current="location"');
  });
  it("does not expose previous account or driver tabs while signing out or loading", () => {
    state.reduxUser = { role: "vendor" };
    for (const status of ["unauthenticated", "loading"] as const) {
      state.status = status;
      state.sessionUser = status === "loading" ? { role: "vendor" } : null;
      const html = render("/partner/pending-requests");
      expect([...html.matchAll(/<a[^>]*href="([^"]+)"/g)].map(match => match[1])).toEqual(["/", "/book?fresh=true", "/explore"]);
      expect(html).not.toContain("Partner mobile navigation");
    }
  });
  it("retains the signed-in rider and driver destinations", () => {
    const rider = render("/");
    expect([...rider.matchAll(/<a[^>]*href="([^"]+)"/g)].map(match => match[1])).toEqual(["/", "/explore", "/book?fresh=true", "/bookings", "/account"]);
    expect(rider).toContain("grid-cols-5");
    state.sessionUser = { role: "vendor" };
    const driver = render("/partners/dashboard");
    expect([...driver.matchAll(/<a[^>]*href="([^"]+)"/g)].map(match => match[1])).toEqual(["/partners/dashboard", "/partner/pending-requests", "/partner/active-ride", "/partner/bookings", "/partner/wallet"]);
    expect(driver).toContain("grid-cols-5");
  });
  it("preserves the full-screen booking and sign-in exclusions for guests", () => {
    state.status = "unauthenticated";
    state.sessionUser = null;
    for (const path of ["/book", "/checkout", "/sign-in", "/ride/fixture"]) expect(render(path)).toBe("");
  });
  it("keeps Book as the larger quick action while indicating the current Account destination", () => {
    const html = render("/account");
    expect(link(html, "/account")).toContain('aria-current="page"');
    expect(link(html, "/book?fresh=true")).toMatch(/<span[^>]+action-bg[^>]*>.*?<svg.*?Book<\/span><\/span>/);
    expect(link(html, "/book?fresh=true")).not.toContain("aria-current");
    expect(link(html, "/account")).toContain('data-selected="true"');
    expect(html).toContain('--selected-index:4');
  });
  it("preserves the larger Book CTA on all rider tab screens", () => {
    const html = render("/");
    expect(link(html, "/book?fresh=true")).toContain("action-bg");
    expect(link(html, "/")).toContain('aria-current="page"');
    for (const path of ["/explore", "/bookings", "/account"]) expect(link(render(path), "/book?fresh=true")).toContain("action-bg");
  });
  it("keeps the selection geometry aligned for guest and rider views", () => {
    expect(render("/explore")).toContain("--selected-index:1");
    expect(render("/bookings")).toContain("--selected-index:3");
    state.status = "unauthenticated";
    state.sessionUser = null;
    expect(render("/explore")).toContain("--selected-index:2");
    expect(render("/explore")).toContain("--tab-count:3");
  });
  it("centers the raised shape with constant shoulder geometry at different widths", () => {
    expect(sculptedPillPath(304)).toContain("H 109 C 117 20 115 1 152 1");
    expect(sculptedPillPath(512)).toContain("H 213 C 221 20 219 1 256 1");
  });
  it("marks Account as the current section on independent child pages", () => {
    expect(link(render("/profile/student-verification"), "/account")).toContain('aria-current="location"');
  });
});
