import { afterEach, describe, it, expect, vi } from "vitest";

const mocks = vi.hoisted(() => ({ connect: vi.fn(), command: vi.fn() }));
vi.mock("@/lib/db", () => ({ default: mocks.connect }));
import { GET } from "./route";

afterEach(() => { vi.resetAllMocks(); vi.unstubAllEnvs(); });
describe("public release readiness", () => {
  it("returns exact production Git commit and successful read-only database ping", async () => {
    const sha = "a".repeat(40);
    vi.stubEnv("VERCEL_GIT_COMMIT_SHA", sha);
    vi.stubEnv("VERCEL_ENV", "production");
    mocks.connect.mockResolvedValue({ readyState: 1, db: { command: mocks.command } });
    mocks.command.mockResolvedValue({ ok: 1 });
    const r = await GET();
    expect(r.status).toBe(200);
    expect(r.headers.get("cache-control")).toContain("no-store");
    expect(await r.json()).toMatchObject({ status: "ok", database: "connected", commit: sha, environment: "production" });
    expect(mocks.command).toHaveBeenCalledWith({ ping: 1 }, { timeoutMS: 3000 });
  });
  it("returns 503 for missing/disconnected database; never pretends readiness", async () => {
    for (const conn of [null, { readyState: 0 }]) {
      mocks.connect.mockResolvedValueOnce(conn);
      const r = await GET();
      expect(r.status).toBe(503);
      expect(await r.json()).toMatchObject({ status: "degraded", database: "unavailable" });
    }
    expect(mocks.command).not.toHaveBeenCalled();
  });
  it("returns 503 with no raw private provider detail if a ping throws", async () => {
    mocks.connect.mockResolvedValue({ readyState: 1, db: { command: mocks.command } });
    mocks.command.mockRejectedValue(new Error("private-internal-error-fixture"));
    const r = await GET();
    expect(r.status).toBe(503);
    expect(await r.text()).not.toContain("private-internal-error-fixture");
  });
  it("does not invent release identity when environment variables are missing or invalid", async () => {
    vi.stubEnv("VERCEL_GIT_COMMIT_SHA", "not-a-git-sha");
    vi.stubEnv("VERCEL_ENV", "not-an-environment");
    mocks.connect.mockResolvedValue({ readyState: 1, db: { command: mocks.command } });
    mocks.command.mockResolvedValue({ ok: 1 });
    expect(await (await GET()).json()).toMatchObject({ commit: null, environment: null });
  });
});
