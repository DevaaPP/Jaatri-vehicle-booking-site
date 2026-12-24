export const dynamic = "force-dynamic";
export const revalidate = 0;

import { NextResponse } from "next/server";
import connectDb from "@/lib/db";

const headers = { "Cache-Control": "no-store, no-cache, must-revalidate" };
const gitSha = /^[a-f0-9]{40}$/i;

/** Public readiness and release identity: no account records, credentials or raw errors. */
export async function GET() {
  const start = Date.now();
  const rawCommit = process.env.VERCEL_GIT_COMMIT_SHA;
  const commit = rawCommit && gitSha.test(rawCommit) ? rawCommit.toLowerCase() : null;
  const environment = ["production", "preview", "development"].includes(process.env.VERCEL_ENV ?? "")
    ? process.env.VERCEL_ENV : null;
  let ready = false;
  try {
    const conn = await connectDb();
    if (conn?.readyState === 1 && conn.db) {
      const response = await conn.db.command({ ping: 1 }, { timeoutMS: 3000 });
      ready = response.ok === 1;
    }
  } catch {
    // Never expose a provider error, connection string or stack trace publicly.
  }
  return NextResponse.json({
    status: ready ? "ok" : "degraded",
    service: "Jaatri Web App",
    database: ready ? "connected" : "unavailable",
    commit,
    environment,
    latencyMs: Date.now() - start,
    timestamp: new Date().toISOString(),
  }, { status: ready ? 200 : 503, headers });
}
