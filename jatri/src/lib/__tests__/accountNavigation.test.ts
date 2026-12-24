import { describe, expect, it } from "vitest";
import { getAccountDestinations, isAccountDestination, showsMobileBottomNav, staffWorkspace } from "@/lib/accountNavigation";

describe("account and trips navigation boundaries", () => {
  it("the rider account hub has exactly three distinct destinations, not bookings", () => {
    expect(getAccountDestinations("user").map(x => x.href)).toEqual(["/profile", "/wallet", "/settings"]);
    expect(getAccountDestinations(undefined).map(x => x.href)).toEqual(["/profile", "/wallet", "/settings"]);
  });
  it("uses the correct partner wallet and never advertises rider wallets to staff", () => {
    expect(getAccountDestinations("vendor").map(x => x.href)).toEqual(["/profile", "/partner/wallet", "/settings"]);
    for (const role of ["admin", "support"] as const) expect(getAccountDestinations(role).map(x => x.href)).toEqual(["/profile", "/settings"]);
  });
  it("keeps account selected on its separately addressable pages, never trips", () => {
    for (const path of ["/account","/profile","/profile/student-verification","/wallet","/referral","/settings"]) expect(isAccountDestination(path)).toBe(true);
    for (const path of ["/bookings","/book","/ride/fixture","/profiles","/partner/wallet"]) expect(isAccountDestination(path)).toBe(false);
  });
  it("retains drawer navigation when the bottom bar is intentionally hidden", () => {
    for (const path of ["/book","/checkout","/ride/fixture","/sign-in","/partner/active-ride"]) expect(showsMobileBottomNav(path)).toBe(false);
    for (const path of ["/account","/profile","/settings","/bookings","/wallet"]) expect(showsMobileBottomNav(path)).toBe(true);
  });
  it("provides role-specific staff links only to the matching role", () => {
    expect(staffWorkspace("admin")?.href).toBe("/admin/dashboard");
    expect(staffWorkspace("support")?.href).toBe("/support/dashboard");
    expect(staffWorkspace("user")).toBeNull();
    expect(staffWorkspace("vendor")).toBeNull();
  });
});
