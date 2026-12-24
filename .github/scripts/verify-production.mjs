import { pathToFileURL } from "node:url";

export const HEALTH_URL = "https://www.jaatri.in/api/health";
const SHA = /^[0-9a-f]{40}$/i;

/** Only an exact healthy production commit counts. Never accept old green responses. */
export function evaluateRelease(status, data, expectedSha) {
  if (!SHA.test(expectedSha ?? "")) return { ready: false, reason: "Invalid expected commit" };
  if (status !== 200) return { ready: false, reason: `HTTP ${Number.isInteger(status) ? status : "unavailable"}` };
  if (!data || !SHA.test(data.commit ?? "")) return { ready: false, reason: "Release identity missing" };
  if (data.commit.toLowerCase() !== expectedSha.toLowerCase()) return { ready: false, reason: "Production still serves a different commit" };
  if (data.environment !== "production") return { ready: false, reason: "Not a production environment" };
  if (data.status !== "ok" || data.database !== "connected") return { ready: false, reason: "Readiness check failed" };
  return { ready: true, reason: "Exact production commit is healthy" };
}

export async function probeProduction(sha, fetcher = fetch) {
  try {
    const r = await fetcher(HEALTH_URL, { method: "GET", redirect: "error", cache: "no-store", signal: AbortSignal.timeout(10000) });
    if (!r.ok) return evaluateRelease(r.status, null, sha);
    return evaluateRelease(r.status, await r.json(), sha);
  } catch {
    // Do not print arbitrary remote HTML or exception content to CI.
    return { ready: false, reason: "Health endpoint unavailable or invalid JSON" };
  }
}

export async function waitForProduction(sha, { probe = probeProduction, sleep = ms => new Promise(resolve => setTimeout(resolve, ms)), attempts = 24, intervalMs = 15000, log = console.log } = {}) {
  if (!SHA.test(sha ?? "")) throw new Error("Invalid GITHUB_SHA; cannot verify production");
  let last;
  for (let i = 0; i < attempts; i++) {
    last = await probe(sha);
    log(`Production verification ${i + 1}/${attempts}: ${last.reason}`);
    if (last.ready) return true;
    if (i + 1 < attempts) await sleep(intervalMs);
  }
  return false;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    if (!(await waitForProduction(process.env.GITHUB_SHA))) {
      console.error("::error::Production did not become healthy at the expected commit within the release verification window. Inspect deployment checks; no rollback was performed.");
      process.exitCode = 1;
    }
  } catch (error) {
    console.error("::error::Unable to verify production release identity.");
    process.exitCode = 1;
  }
}
