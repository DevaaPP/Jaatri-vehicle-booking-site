import test from "node:test";
import assert from "node:assert/strict";
import { evaluateRelease, probeProduction, waitForProduction, HEALTH_URL } from "./verify-production.mjs";

const sha = "a".repeat(40), other = "b".repeat(40);
const healthy = { status: "ok", database: "connected", commit: sha, environment: "production" };

test("exact production identity and readiness are required", () => {
  assert.equal(evaluateRelease(200, healthy, sha).ready, true);
  assert.equal(evaluateRelease(200, { ...healthy, commit: other }, sha).ready, false);
  assert.equal(evaluateRelease(200, { ...healthy, environment: "preview" }, sha).ready, false);
  assert.equal(evaluateRelease(200, { ...healthy, status: "degraded" }, sha).ready, false);
  assert.equal(evaluateRelease(200, { ...healthy, database: "unavailable" }, sha).ready, false);
  assert.equal(evaluateRelease(503, healthy, sha).ready, false);
  assert.equal(evaluateRelease(200, { ...healthy, commit: null }, sha).ready, false);
  assert.equal(evaluateRelease(200, healthy, "not-a-commit").ready, false);
});

test("probe uses only one fixed HTTPS read-only endpoint and rejects redirects or malformed content", async () => {
  assert.equal((await probeProduction(sha, async (url, options) => {
    assert.equal(url, HEALTH_URL);
    assert.equal(options.method, "GET");
    assert.equal(options.redirect, "error");
    return { ok: true, status: 200, json: async () => healthy };
  })).ready, true);
  assert.equal((await probeProduction(sha, async () => { throw Error("redirect or timeout"); })).ready, false);
  assert.equal((await probeProduction(sha, async () => ({ ok: true, status: 200, json: async () => { throw Error("invalid"); } }))).ready, false);
  assert.equal((await probeProduction(sha, async () => ({ ok: false, status: 503 }))).ready, false);
});

test("waits for the expected commit instead of accepting the previous healthy build", async () => {
  let count = 0, pauses = 0;
  const options = { attempts: 3, sleep: async () => { pauses++; }, log: () => {},
    probe: async () => evaluateRelease(200, count++ < 2 ? { ...healthy, commit: other } : healthy, sha) };
  assert.equal(await waitForProduction(sha, options), true);
  assert.equal(pauses, 2);
});

test("never reports success if production remains stale, and bounds retries", async () => {
  let count = 0;
  assert.equal(await waitForProduction(sha, { attempts: 2, sleep: async () => {}, log: () => {},
    probe: async () => { count++; return evaluateRelease(200, { ...healthy, commit: other }, sha); } }), false);
  assert.equal(count, 2);
  await assert.rejects(() => waitForProduction("not-a-sha"), /Invalid/);
});
