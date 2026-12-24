import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import MobileBottomNav from "./MobileBottomNav";
const state = vi.hoisted(() => ({ path: "/account" }));
vi.mock("next/navigation", () => ({ usePathname: () => state.path }));
vi.mock("react-redux", () => ({ useSelector: () => null }));
vi.mock("next-auth/react", () => ({ useSession: () => ({ data: { user: { role: "user" } } }) }));
vi.mock("@/context/LanguageContext", () => ({ LocalizedText: ({ fallback }: { fallback: string }) => fallback }));
const render = (path: string) => {
  state.path = path;
  return renderToStaticMarkup(createElement(MobileBottomNav));
};
const link = (html: string, href: string) => html.match(new RegExp(`<a[^>]*href="${href.replace("?", "\\?")}"[^>]*>.*?</a>`))?.[0] || "";
describe("mobile app navigation", () => {
  it("indicates the Account destination without highlighting Book as a competing primary action", () => {
    const html = render("/account");
    expect(link(html, "/account")).toContain('aria-current="page"');
    expect(link(html, "/book?fresh=true")).not.toContain("action-bg");
    expect(link(html, "/account")).toContain("surface-subtle");
  });
  it("preserves the Book CTA on the home screen", () => {
    const html = render("/");
    expect(link(html, "/book?fresh=true")).toContain("action-bg");
    expect(link(html, "/")).toContain('aria-current="page"');
  });
  it("marks Account as the current section on independent child pages", () => {
    expect(link(render("/profile/student-verification"), "/account")).toContain('aria-current="location"');
  });
});
