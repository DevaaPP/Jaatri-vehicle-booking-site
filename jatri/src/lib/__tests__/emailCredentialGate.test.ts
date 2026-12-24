import { beforeEach, describe, expect, it, vi } from "vitest";
import "@/auth";

const { captured, findOne, updateOne, findById, compare, completePhoneOtp } = vi.hoisted(() => ({
  captured: { config: null as any },
  findOne: vi.fn(), updateOne: vi.fn(), findById: vi.fn(), compare: vi.fn(), completePhoneOtp: vi.fn(),
}));
vi.mock("next-auth", () => ({ default: (config: unknown) => { captured.config = config; return {}; } }));
vi.mock("next-auth/providers/credentials", () => ({ default: (options: unknown) => options }));
vi.mock("next-auth/providers/google", () => ({ default: (options: unknown) => options }));
vi.mock("@/lib/db", () => ({ default: async () => ({}) }));
vi.mock("@/models/user.model", () => ({ default: { findOne, updateOne, findById } }));
vi.mock("bcryptjs", () => ({ default: { compare } }));
vi.mock("@/lib/phoneOtpChallenge", () => ({ completePhoneOtp }));
vi.mock("@/lib/rateLimit", () => ({ rateLimiter: { check: () => ({ allowed: true }), reset: vi.fn() } }));

describe("credential and Google verification gate", () => {
  beforeEach(() => {
    findOne.mockReset();
    updateOne.mockReset();
    findById.mockReset();
    compare.mockReset().mockResolvedValue(true);
  });
  it("rejects password sign-in until the email is verified", async () => {
    findOne.mockResolvedValue({ _id: "fixture", password: "hash", isEmailVerified: false });
    await expect(captured.config.providers[0].authorize({ email: "fixture@example.invalid", password: "password" })).rejects.toThrow("Incorrect email or password");
    expect(compare).toHaveBeenCalledTimes(1);
  });
  it("makes unknown-email and incorrect-password failures identical", async () => {
    findOne.mockResolvedValueOnce(null).mockResolvedValueOnce({ _id: "fixture", password: "hash", isEmailVerified: true, emailAuthMethod: "password" });
    compare.mockResolvedValue(false);
    for (let i = 0; i < 2; i++) {
      await expect(captured.config.providers[0].authorize({ email: "fixture@example.invalid", password: "wrong" })).rejects.toThrow("Incorrect email or password");
    }
    expect(compare).toHaveBeenCalledTimes(2);
  });
  it("allows verified password accounts without modifying their role", async () => {
    findOne.mockResolvedValue({ _id: "fixture", email: "fixture@example.invalid", name: "Fixture", role: "vendor", password: "hash", isEmailVerified: true });
    expect(await captured.config.providers[0].authorize({ email: "fixture@example.invalid", password: "password" })).toMatchObject({ id: "fixture", role: "vendor" });
  });
  it("does not use an unverified Google profile", async () => {
    expect(await captured.config.callbacks.signIn({ user: { email: "fixture@example.invalid" }, account: { provider: "google" }, profile: { email_verified: false } })).toBe(false);
    expect(findOne).not.toHaveBeenCalled();
  });
  it("does not activate a pre-existing unverified password when Google proves email ownership", async () => {
    findOne.mockResolvedValue({ _id: "fixture", role: "user", password: "legacy", isEmailVerified: false });
    updateOne.mockResolvedValue({ matchedCount: 1 });
    findById.mockResolvedValue({ _id: "fixture", role: "user", isEmailVerified: true, emailAuthMethod: "google" });
    const user = { email: "fixture@example.invalid" };
    expect(await captured.config.callbacks.signIn({ user, account: { provider: "google" }, profile: { email_verified: true } })).toBe(true);
    expect(updateOne).toHaveBeenCalledWith(
      { _id: "fixture", isEmailVerified: { $ne: true }, emailAuthMethod: { $ne: "password" } },
      { $set: { isEmailVerified: true, emailAuthMethod: "google" }, $unset: { password: 1, emailRegistration: 1 } },
    );
    expect(user).toMatchObject({ id: "fixture", role: "user" });
  });
  it("rejects password login to a Google account even if a legacy hash is present", async () => {
    findOne.mockResolvedValue({ _id: "fixture", password: "legacy", emailAuthMethod: "google", isEmailVerified: true });
    await expect(captured.config.providers[0].authorize({ email: "fixture@example.invalid", password: "password" })).rejects.toThrow("Incorrect email or password");
    expect(compare).toHaveBeenCalledTimes(1);
  });
  it("rejects Google for verified password accounts, including legacy accounts", async () => {
    for (const method of ["password", undefined]) {
      findOne.mockResolvedValue({ _id: "fixture", password: "hash", isEmailVerified: true, emailAuthMethod: method });
      expect(await captured.config.callbacks.signIn({ user: { email: "fixture@example.invalid" }, account: { provider: "google" }, profile: { email_verified: true } })).toBe("/sign-in?error=OriginalSignInMethod");
    }
    expect(updateOne).not.toHaveBeenCalled();
  });
  it("allows verified Google accounts and records the method for legacy Google-only accounts", async () => {
    const user = { email: "fixture@example.invalid" };
    findOne.mockResolvedValueOnce({ _id: "fixture", role: "user", isEmailVerified: true, emailAuthMethod: "google" })
      .mockResolvedValueOnce({ _id: "fixture", role: "user", isEmailVerified: true });
    updateOne.mockResolvedValue({ matchedCount: 1 });
    for (let i=0;i<2;i++) {
      expect(await captured.config.callbacks.signIn({ user, account: { provider: "google" }, profile: { email_verified: true } })).toBe(true);
    }
    expect(updateOne).toHaveBeenCalledTimes(1);
    expect(updateOne).toHaveBeenCalledWith(expect.objectContaining({ _id: "fixture", isEmailVerified: true }), { $set: { emailAuthMethod: "google" } });
  });
  it("does not override a concurrent password verification", async () => {
    findOne.mockResolvedValue({ _id: "fixture", role: "user", isEmailVerified: false });
    updateOne.mockResolvedValue({ matchedCount: 0 });
    findById.mockResolvedValue({ _id: "fixture", role: "user", isEmailVerified: true, emailAuthMethod: "password" });
    expect(await captured.config.callbacks.signIn({ user: { email: "fixture@example.invalid" }, account: { provider: "google" }, profile: { email_verified: true } })).toBe("/sign-in?error=OriginalSignInMethod");
  });

  it("rejects web sessions issued before a password reset, including legacy tokens", async () => {
    const token = { id: "fixture", name: "Fixture", email: "fixture@example.invalid", role: "user" };
    const jwt = captured.config.callbacks.jwt;
    findById.mockReturnValue({ select: vi.fn().mockResolvedValue({ ...token, sessionVersion: 1 }) });
    expect(await jwt({ token: { ...token } })).toBeNull();
    expect(await jwt({ token: { ...token, sessionVersion: 0 } })).toBeNull();
    expect(await jwt({ token: { ...token, sessionVersion: 1 } })).toMatchObject({ sessionVersion: 1 });
    expect(await jwt({ token: {}, user: { ...token, sessionVersion: 1 } })).toMatchObject({ sessionVersion: 1 });
  });
  it("requires a dedicated email sign-in for support, not a phone OTP", async () => {
    completePhoneOtp.mockRejectedValueOnce(new Error("Staff must use their dedicated verified email."));
    await expect(captured.config.providers[0].authorize({ isPhoneLogin: "true", phone: "9999900001", otp: "123456", phoneChallengeId: "fixture-challenge" })).rejects.toThrow("dedicated verified email");
    expect(completePhoneOtp).toHaveBeenCalledWith(expect.objectContaining({ purpose: "login", challengeId: "fixture-challenge" }));
    expect(compare).not.toHaveBeenCalled();
  });

});
