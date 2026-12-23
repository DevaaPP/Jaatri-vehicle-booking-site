import { describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { proxy } from "@/proxy";
vi.mock("@/auth", () => ({ auth: vi.fn().mockResolvedValue(null) }));
import { studentStatusLabel } from "../studentProfileStatus";
import { authDestination, safeAuthReturn, signInHref } from "../authNavigation";
describe("profile benefit navigation", () => {
  it("distinguishes unknown status and retrieval failure from not verified", () => {
    expect(studentStatusLabel(null)).toBe("View verification status");
    expect(studentStatusLabel("verified", true)).toBe("Status unavailable");
    expect(studentStatusLabel("not_verified")).toBe("Not verified");
    expect(studentStatusLabel("verified")).toContain("Verified");
    expect(studentStatusLabel("pending")).toContain("under review");
    expect(studentStatusLabel("expired")).toContain("expired");
    expect(studentStatusLabel("rejected")).toContain("not approved");
  });
  it.each(["/profile/student-verification", "/referral?code=FIXTURE123"])("requires sign-in for %s with exact return path", async route => {
    const response = await proxy(new NextRequest("https://jaatri.invalid" + route));
    expect(response.status).toBe(307);
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(new URL(response.headers.get("location")!).searchParams.get("returnTo")).toBe(route);
  });
  it("keeps student and referral destinations safe across sign-in, including invite code", () => {
    const student = "/profile/student-verification";
    const referral = "/referral?code=FIXTURE123";
    expect(safeAuthReturn(student)).toBe(student);
    expect(authDestination("user", student)).toBe(student);
    expect(authDestination("user", referral)).toBe(referral);
    expect(safeAuthReturn("/profile/arbitrary")).toBe("/");
    expect(safeAuthReturn("//other.invalid/profile/student-verification")).toBe("/");
    expect(new URL(signInHref(student), "https://jaatri.invalid").searchParams.get("returnTo")).toBe(student);
  });
});
