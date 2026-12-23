import { beforeEach, describe, expect, it, vi } from "vitest";
import "@/auth";

const { captured, findOne, updateOne, findById, compare } = vi.hoisted(() => ({
  captured: { config: null as any },
  findOne: vi.fn(), updateOne: vi.fn(), findById: vi.fn(), compare: vi.fn(),
}));
vi.mock("next-auth", () => ({ default: (config: unknown) => { captured.config = config; return {}; } }));
vi.mock("next-auth/providers/credentials", () => ({ default: (options: unknown) => options }));
vi.mock("next-auth/providers/google", () => ({ default: (options: unknown) => options }));
vi.mock("@/lib/db", () => ({ default: async () => ({}) }));
vi.mock("@/models/user.model", () => ({ default: { findOne, updateOne, findById } }));
vi.mock("bcryptjs", () => ({ default: { compare } }));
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
    await expect(captured.config.providers[0].authorize({ email: "fixture@example.invalid", password: "password" })).rejects.toThrow("Email verification required");
    expect(compare).not.toHaveBeenCalled();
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
    findById.mockResolvedValue({ _id: "fixture", role: "user", isEmailVerified: true });
    const user = { email: "fixture@example.invalid" };
    expect(await captured.config.callbacks.signIn({ user, account: { provider: "google" }, profile: { email_verified: true } })).toBe(true);
    expect(updateOne).toHaveBeenCalledWith(
      { _id: "fixture", isEmailVerified: { $ne: true } },
      { $set: { isEmailVerified: true }, $unset: { password: 1, emailRegistration: 1 } },
    );
    expect(user).toMatchObject({ id: "fixture", role: "user" });
  });
});
