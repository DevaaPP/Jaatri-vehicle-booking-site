import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import { encode } from "next-auth/jwt";
import { createRequire } from "node:module";
import type { NextAuthConfig } from "next-auth";
import User from "@/models/user.model";
import connectDb from "@/lib/db";
import { POST as request } from "@/app/api/auth/password-reset/request/route";
import { POST as confirm } from "@/app/api/auth/password-reset/confirm/route";
import { RESET_REQUEST_MESSAGE, RESET_INVALID_MESSAGE } from "@/lib/passwordReset";

const uri = process.env.PASSWORD_RESET_FIXTURE_MONGO;
if (uri && !/^mongodb:\/\/127\.0\.0\.1:\d+\/password_reset_fixture$/.test(uri)) throw new Error("Disposable loopback database required");
const { captured, tasks, sendMail, configured, check } = vi.hoisted(() => ({
  captured: { config: null as unknown as NextAuthConfig },
  tasks: [] as Array<() => Promise<void>>, sendMail: vi.fn(), configured: vi.fn(), check: vi.fn(),
}));
// Capture the application configuration, but exercise the real Auth.js HTTP
// session action with an encrypted/signed cookie. NextAuth's framework adapter
// imports next/server extensionlessly, which is unavailable in Node's ESM test loader.
vi.mock("next-auth", () => ({ default: (config: NextAuthConfig) => { captured.config = config; return {}; } }));
vi.mock("next/server", async (importOriginal) => ({ ...(await importOriginal<object>()), after: (fn: () => Promise<void>) => { tasks.push(fn); } }));
vi.mock("@/lib/mailer", () => ({ sendMail, isMailConfigured: configured }));
vi.mock("@/lib/rateLimit", () => ({ getClientIp: () => "127.0.0.1", rateLimiter: { check, reset: vi.fn() }, getRateLimitHeaders: () => ({}) }));

const post = (path: string, body: object) => new NextRequest("http://localhost/api/auth/password-reset/" + path, { method: "POST", body: JSON.stringify(body) });
const ask = async (email: string) => {
  const response = await request(post("request", { email }));
  for (const fn of tasks.splice(0)) await fn();
  return { status: response.status, body: await response.json() };
};
const verify = (email: string, challengeId: string, code: string, password = "NextFixturePassword123!") =>
  confirm(post("confirm", { email, challengeId, code, password }));
const readCode = () => />(\d{6})</.exec(sendMail.mock.lastCall?.[2] || "")?.[1] || "";
let seq = 0;
const nextEmail = () => `reset-${++seq}@example.invalid`;
const oldPassword = "PreviousFixturePassword123!";
let oldHash: string;
async function seed(overrides: Record<string, unknown> = {}) {
  const email = nextEmail();
  const user = await User.create({ name: "Fixture", email, role: "user", isEmailVerified: true, password: oldHash, emailAuthMethod: "password", ...overrides });
  return { email, user };
}

describe.skipIf(!uri)("password reset on isolated MongoDB", () => {
  beforeAll(async () => {
    vi.stubEnv("MONGODB_URI", uri!);
    vi.stubEnv("AUTH_SECRET", "isolated-password-reset-session-fixture-secret");
    vi.stubEnv("NEXTAUTH_URL", "http://localhost");
    expect(await connectDb()).toBeTruthy();
    await User.init();
    oldHash = await bcrypt.hash(oldPassword, 10);
  }, 30_000);
  afterAll(async () => { await mongoose.disconnect(); vi.unstubAllEnvs(); });
  beforeEach(() => {
    tasks.length = 0;
    sendMail.mockReset().mockResolvedValue({ success: true, messageId: "fixture" });
    configured.mockReturnValue(true);
    check.mockReturnValue({ allowed: true });
  });

  it("does not enumerate, create, or send mail for unknown, Google-only or unverified accounts", async () => {
    const unknown = nextEmail();
    const google = await seed({ emailAuthMethod: "google" });
    const unverified = await seed({ isEmailVerified: false });
    const valid = await seed();
    for (const email of [unknown, google.email, unverified.email, valid.email]) {
      const result = await ask(email);
      expect(result.status).toBe(202);
      expect(result.body).toMatchObject({ message: RESET_REQUEST_MESSAGE, challengeId: expect.any(String), retryAfter: 120 });
      expect(result.body).not.toHaveProperty("otp");
    }
    expect(sendMail).toHaveBeenCalledTimes(1);
    expect(await User.findOne({ email: unknown })).toBeNull();
    expect((await User.findById(google.user._id).select("+passwordReset"))?.passwordReset).toBeUndefined();
    expect((await User.findById(unverified.user._id).select("+passwordReset"))?.passwordReset).toBeUndefined();
  });

  it("consumes each reset exactly once, hashes the new password, invalidates web session versions, and preserves staff roles", async () => {
    const { email, user } = await seed({ role: "support", sessionVersion: 4 });
    const secret = process.env.AUTH_SECRET!;
    await import("@/auth");
    const authRequire = createRequire(createRequire(import.meta.url).resolve("next-auth"));
    const { Auth } = await import(/* @vite-ignore */ authRequire.resolve("@auth/core"));
    const sessionToken = await encode({ secret, salt: "authjs.session-token", token: {
      id: String(user._id), email, name: "Fixture", role: "support", sessionVersion: 4,
    } });
    const sessionRequest = () => Auth(new Request("http://localhost/api/auth/session", {
      headers: { cookie: "authjs.session-token=" + sessionToken },
    }), { ...captured.config, basePath: "/api/auth", secret });
    expect((await (await sessionRequest()).json())?.user?.role).toBe("support");
    const { body } = await ask(email);
    const code = readCode();
    expect(code).toMatch(/^\d{6}$/);
    expect((await User.findById(user._id))?.passwordReset).toBeUndefined();
    const pending = await User.findById(user._id).select("+passwordReset");
    expect(pending?.passwordReset?.hash).not.toBe(code);
    expect(pending?.passwordReset?.acceptedAt).toBeInstanceOf(Date);
    const results = await Promise.all([verify(email, body.challengeId, code), verify(email, body.challengeId, code)]);
    expect(results.map(result => result.status).sort()).toEqual([200, 401]);
    const updated = await User.findById(user._id).select("+passwordReset");
    expect(updated?.sessionVersion).toBe(5);
    expect(await (await sessionRequest()).json()).toBeNull();
    expect(updated?.role).toBe("support");
    expect(updated?.emailAuthMethod).toBe("password");
    expect(updated?.passwordReset).toBeUndefined();
    expect(await bcrypt.compare(oldPassword, updated!.password!)).toBe(false);
    expect(await bcrypt.compare("NextFixturePassword123!", updated!.password!)).toBe(true);
    expect((await verify(email, body.challengeId, code)).status).toBe(401);
  }, 15_000);

  it("keeps the same outward response when email delivery fails and blocks unaccepted codes", async () => {
    for (const outcome of [{ success: false }, { success: true, isSimulated: true }, { success: true }]) {
      const { email, user } = await seed();
      sendMail.mockResolvedValueOnce(outcome);
      const result = await ask(email);
      expect(result.status).toBe(202);
      const response = await verify(email, result.body.challengeId, readCode());
      expect(response.status).toBe(401);
      expect((await response.json()).message).toBe(RESET_INVALID_MESSAGE);
      expect((await User.findById(user._id))?.password).toBe(oldHash);
    }
    configured.mockReturnValue(false);
    const { email } = await seed();
    expect((await ask(email)).status).toBe(202);
  }, 15_000);

  it("limits attempts atomically, enforces cooldown and rejects expired or superseded challenges", async () => {
    const { email, user } = await seed();
    const first = await ask(email);
    const code = readCode();
    await ask(email);
    expect(sendMail).toHaveBeenCalledTimes(1);
    const wrong = code === "123456" ? "654321" : "123456";
    const invalids = await Promise.all(Array.from({ length: 7 }, () => verify(email, first.body.challengeId, wrong)));
    expect(invalids.every(result => result.status === 401)).toBe(true);
    const pending = await User.findById(user._id).select("+passwordReset");
    expect(pending?.passwordReset?.attempts).toBe(5);
    expect((await verify(email, first.body.challengeId, code)).status).toBe(401);
    await User.updateOne({ _id: user._id }, { $set: { "passwordReset.requestedAt": new Date(Date.now() - 15 * 60_000), "passwordReset.expiresAt": new Date(Date.now() - 1000) } });
    const replacement = await ask(email);
    expect(sendMail).toHaveBeenCalledTimes(2);
    expect((await verify(email, first.body.challengeId, code)).status).toBe(401);
    const replacementCode = readCode();
    expect((await verify(email, replacement.body.challengeId, replacementCode, "weak")).status).toBe(400);
    expect((await verify(email, replacement.body.challengeId, replacementCode)).status).toBe(200);
  }, 20_000);

  it("supports verified legacy bcrypt accounts without modifying any unverified identity", async () => {
    const { email, user } = await seed({ emailAuthMethod: undefined });
    const result = await ask(email);
    expect((await verify(email, result.body.challengeId, readCode())).status).toBe(200);
    expect((await User.findById(user._id))?.emailAuthMethod).toBe("password");
  });
});
