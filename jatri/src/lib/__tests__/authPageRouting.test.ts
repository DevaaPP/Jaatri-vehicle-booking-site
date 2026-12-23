import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { proxy } from "@/proxy";
import SignInPage from "@/app/sign-in/page";

const { auth, redirect } = vi.hoisted(() => ({
  auth: vi.fn(),
  redirect: vi.fn((destination: string) => { throw new Error("Redirect: " + destination); }),
}));
vi.mock("@/auth", () => ({ auth }));
vi.mock("next/navigation", () => ({ redirect }));
vi.mock("@/features/auth/components/AuthScreen", () => ({ default: () => null }));

describe("sign-in page entry and post-session redirects", () => {
  beforeEach(() => { auth.mockReset(); redirect.mockClear(); });

  it("allows anonymous visitors to reach the full-page sign-in screen", async () => {
    const result = await proxy(new NextRequest("https://jaatri.invalid/sign-in"));
    expect(result.status).toBe(200);
    expect(auth).not.toHaveBeenCalled();
    auth.mockResolvedValue(null);
    const element = await SignInPage({ searchParams: Promise.resolve({ returnTo: "/checkout" }) });
    expect(element.props).toMatchObject({ returnTo: "/checkout" });
  });

  it("redirects a protected page to sign-in and keeps the return path", async () => {
    auth.mockResolvedValue(null);
    const result = await proxy(new NextRequest("https://jaatri.invalid/checkout?ref=review"));
    const destination = new URL(result.headers.get("location")!);
    expect(result.status).toBe(307);
    expect(destination.pathname).toBe("/sign-in");
    expect(destination.searchParams.get("returnTo")).toBe("/checkout?ref=review");
    expect(result.headers.get("cache-control")).toContain("no-store");
    expect((await proxy(new NextRequest("https://jaatri.invalid/api/me"))).status).toBe(401);
  });

  it.each([["user", "/checkout"], ["admin", "/admin/dashboard"], ["support", "/support/dashboard"], ["vendor", "/partners/dashboard"]])(
    "returns the authenticated %s to its appropriate destination", async (role, destination) => {
      auth.mockResolvedValue({ user: { role } });
      await expect(SignInPage({ searchParams: Promise.resolve({ returnTo: "/checkout" }) })).rejects.toThrow("Redirect: " + destination);
      expect(redirect).toHaveBeenCalledWith(destination);
    },
  );

  it("normalizes an unsafe return URL before rendering", async () => {
    auth.mockResolvedValue(null);
    const element = await SignInPage({ searchParams: Promise.resolve({ returnTo: "//outside.invalid", error: "OriginalSignInMethod" }) });
    expect(element.props).toMatchObject({ returnTo: "/", authError: "OriginalSignInMethod" });
  });
});
