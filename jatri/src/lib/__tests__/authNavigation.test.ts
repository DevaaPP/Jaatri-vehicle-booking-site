import { describe, expect, it } from "vitest";
import { authDestination, isStaffAccount, safeAuthReturn, signInHref } from "../authNavigation";

describe("dedicated authentication page routing", () => {
  it.each(["https://evil.invalid", "//evil.invalid", "/\\evil.invalid", "/%5cevil.invalid",
    "/%2fevil.invalid", "/sign-in?returnTo=%2Fbook", "/%73ign-in", "/api/auth/signin",
    "/a/../sign-in", "/unknown-route", "/_next/test", "/%00", "/%252fexample"])("rejects unsafe target %s", (target) => {
    expect(safeAuthReturn(target)).toBe("/");
  });
  it("preserves same-origin route, query and hash", () => {
    const route = "/book?pickup=Guwahati&drop=Silchar#route";
    expect(safeAuthReturn(route)).toBe(route);
    expect(new URL(signInHref(route), "https://jaatri.invalid").searchParams.get("returnTo")).toBe(route);
  });
  it("returns riders to the selected review, while enforcing role destinations", () => {
    expect(authDestination("user", "/checkout")).toBe("/checkout");
    expect(authDestination("user", "/admin/dashboard")).toBe("/");
    expect(authDestination("user", "/support/dashboard")).toBe("/");
    expect(authDestination("user", "/partner/onboard/vehicle")).toBe("/partner/onboard/vehicle");
    expect(authDestination("vendor", "/checkout")).toBe("/partners/dashboard");
    expect(authDestination("vendor", "/help/requests?bookingId=fixture")).toBe("/help/requests?bookingId=fixture");
    expect(safeAuthReturn("/help/requests?bookingId=fixture")).toBe("/help/requests?bookingId=fixture");
    expect(authDestination("admin", "/book")).toBe("/admin/dashboard");
    expect(authDestination("support", "/book")).toBe("/support/dashboard");
    expect(authDestination("support", "/support/tickets/123")).toBe("/support/tickets/123");
  });
  it("only exempts staff from post-sign-in phone prompts", () => {
    expect(isStaffAccount("admin")).toBe(true);
    expect(isStaffAccount("support")).toBe(true);
    expect(isStaffAccount("vendor")).toBe(false);
    expect(isStaffAccount("user")).toBe(false);
  });
});
