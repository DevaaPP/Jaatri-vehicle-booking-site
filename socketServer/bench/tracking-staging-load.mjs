// Full gateway plus isolated local Mongo/Redis; never targets any existing service.
import assert from "node:assert/strict";
import { fork } from "node:child_process";
import { performance } from "node:perf_hooks";
import { setTimeout as wait } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { io as connect } from "socket.io-client";
import { startServices, signUser, toBookingId, toUserId } from "./tracking-staging-services.mjs";

const clock = () => performance.timeOrigin + performance.now();
const intervalMs = 5000;
const buckets = 100;
const settleMs = 2500;
const clientWorkers = 8;
const self = fileURLToPath(import.meta.url);
const status = "started";

async function clients() {
  const sockets = [];
  const drivers = [];
  const riders = [];
  let urls, secret, errors = 0, disconnected = 0, phase;
  const dial = (index, namespace, id) => {
    const socket = connect(urls[index] + namespace, {
      auth: {
        bookingId: id,
        token: signUser(secret, toUserId(parseInt(id, 16), namespace === "/rider-live" ? "rider" : "driver")),
      }, forceNew: true, transports: ["websocket"], reconnection: false, timeout: 15000,
    });
    sockets.push(socket);
    return socket;
  };
  const gate = (socket, event, verify = () => {}) => new Promise((done, fail) => {
    const timer = setTimeout(() => fail(new Error(`Timed out awaiting ${event}`)), 17000);
    socket.once(event, (p) => { clearTimeout(timer); try { verify(p); done(); } catch (e) { fail(e); } });
    socket.once("connect_error", (e) => { clearTimeout(timer); fail(e); });
  });
  async function openRider(entry, node) {
    const socket = dial(node, "/rider-live", entry.id);
    const ready = gate(socket, "ride-snapshot", (s) => {
      assert.equal(s.bookingId, entry.id); assert.equal(s.status, status);
    });
    socket.on("connect_error", () => errors++);
    socket.on("disconnect", () => disconnected++);
    socket.on("ride-driver-position", (point) => {
      if (!phase) return;
      if (point.bookingId !== entry.id) { phase.wrongRide++; return; }
      const round = Math.round(point.latitude * 100) - phase.tag * 100;
      if (round < 0 || round >= phase.rounds || entry.sent[round] === undefined) return;
      if (entry.seen.has(round)) { phase.duplicates++; return; }
      entry.seen.add(round);
      const age = clock() - entry.sent[round];
      phase[entry.cross ? "cross" : "same"].push(age);
    });
    await ready;
    return socket;
  }
  process.on("message", async (m) => {
    try {
      if (m.kind === "setup") {
        urls = m.urls;
        secret = m.secret;
        for (let start = m.start; start < m.end; start += 20) {
          const jobs = [];
          for (let i = start; i < Math.min(m.end, start + 20); i++) {
            const id = toBookingId(i);
            const riderNode = 1 + i % 2;
            const driverNode = 3 - riderNode;
            const entry = { id, cross: true, sent: [], seen: new Set() };
            const d = dial(driverNode, "/driver-gps", id);
            d.on("disconnect", () => disconnected++);
            d.on("connect_error", () => errors++);
            drivers.push(d);
            riders.push(entry);
            jobs.push(gate(d, "connect"), openRider(entry, riderNode));
          }
          await Promise.all(jobs);
          await wait(10);
        }
        process.send({ kind: "clients-ready", riders: riders.length });
      } else if (m.kind === "run") {
        phase = { tag: m.tag, rounds: m.rounds, cross: [], same: [], duplicates: 0, wrongRide: 0, sent: 0, schedulerLagMax: 0 };
        riders.forEach((e) => { e.sent = []; e.seen.clear(); });
        for (let r = 0; r < m.rounds; r++) {
          for (let b = 0; b < buckets; b++) {
            const due = m.start + (r + b / buckets) * intervalMs;
            const remaining = due - Date.now();
            if (remaining > 0) await wait(remaining);
            phase.schedulerLagMax = Math.max(phase.schedulerLagMax, Date.now() - due);
            for (let i = b; i < riders.length; i += buckets) {
              assert(drivers[i].connected);
              const e = riders[i];
              e.sent[r] = clock();
              drivers[i].emit("driver-location-update", {
                bookingId: e.id, latitude: m.tag + r / 100, longitude: 0,
              });
              phase.sent++;
            }
          }
        }
        await wait(Math.max(0, m.start + m.rounds * intervalMs + settleMs - Date.now()));
        process.send({ kind: "result", ...phase, errors, disconnected });
        phase = null;
      } else if (m.kind === "stop") {
        sockets.forEach((s) => s.disconnect());
        process.exit(0);
      }
    } catch (e) {
      console.error(e);
      process.exit(1);
    }
  });
}

const pctl = (a, p) => a.length ? +a[Math.ceil(a.length * p) - 1].toFixed(2) : null;
function distribution(a) {
  a.sort((x, y) => x - y);
  return { n: a.length, p50: pctl(a, 0.5), p95: pctl(a, 0.95), p99: pctl(a, 0.99), max: pctl(a, 1) };
}

async function main() {
  const n = Number(process.argv[2] ?? 10000);
  assert(Number.isInteger(n) && n >= 8 && n <= 10000 && n % 8 === 0, "Use a ride count divisible by 8, from 8 to 10000");
  const children = [];
  const stage = await startServices(n);
  const startChild = (role) => {
    const child = fork(self, [role], { stdio: ["ignore", "inherit", "inherit", "ipc"] });
    children.push(child);
    return child;
  };
  function expect(child, kind, sent) {
    return new Promise((done, fail) => {
      const clean = () => {
        clearTimeout(timer);
        child.off("message", read);
        child.off("exit", exit);
        child.off("error", error);
      };
      const error = (e) => { clean(); fail(e); };
      const exit = (code, signal) => error(new Error(`Worker exited: ${code ?? signal}`));
      const read = (m) => { if (m.kind === kind) { clean(); done(m); } };
      const timer = setTimeout(() => error(new Error(`Worker timeout for ${kind}`)), 308000);
      child.on("message", read);
      child.once("exit", exit);
      child.once("error", error);
      if (sent) child.send(sent, (e) => { if (e) error(e); });
    });
  }
  try {
    const gateways = await Promise.all([
      stage.startGateway({ batch: true }),
      stage.startGateway({ mode: "rider-tracking" }),
      stage.startGateway({ mode: "rider-tracking" }),
    ]);
    const urls = gateways.map((g) => g.baseUrl);
    const workers = Array.from({ length: clientWorkers }, () => startChild("clients"));
    const begin = Date.now(), perWorker = n / clientWorkers;
    await Promise.all(workers.map((w, i) => expect(w, "clients-ready", {
      kind: "setup", urls, secret: stage.secret, start: i * perWorker, end: (i + 1) * perWorker,
    })));
    const setupSeconds = +((Date.now() - begin) / 1000).toFixed(2);
    const before = await Promise.all(gateways.map((g) => g.health()));
    assert.deepEqual(before.map((g) => g.connectedSockets), [0, n, n]);
    assert(before.every((g) => g.riderLiveReady && g.riderPositionRelay === "ready"));

    const dbQueries = async () => Number((await stage.db.admin().serverStatus()).opcounters.query);
    const dbBefore = await dbQueries();
    const rounds = Number(process.env.BENCH_GPS_ROUNDS ?? 6);
    assert(Number.isInteger(rounds) && rounds > 0 && rounds <= 54,
      "Use 1–54 GPS rounds; per-worker timeout is adjustable below");
    const results = await Promise.all(workers.map((w) => expect(w, "result", {
      kind: "run", tag: 20, rounds, start: Date.now() + 1000,
    })));
    const dbAfter = await dbQueries();
    const after = await Promise.all(gateways.map((g) => g.health()));
    const sum = (key) => results.reduce((p, r) => p + r[key], 0);
    const run = {
      rides: n, sockets: before.map((g) => g.connectedSockets),
      setupSeconds, rounds, intervalMs, seconds: rounds * intervalMs / 1000, sent: sum("sent"),
      same: distribution(results.flatMap((r) => r.same)),
      cross: distribution(results.flatMap((r) => r.cross)),
      all: distribution(results.flatMap((r) => [...r.same, ...r.cross])),
      duplicate: sum("duplicates"), wrongRide: sum("wrongRide"),
      connectionErrors: sum("errors"), disconnects: sum("disconnected"),
      mongoQueriesDuringRun: dbAfter - dbBefore,
      gpsBatchReads: after.slice(1).reduce((t, g, i) => t + g.gpsAuthorizationBatch.reads - before[i + 1].gpsAuthorizationBatch.reads, 0),
      gpsBatchIds: after.slice(1).reduce((t, g, i) => t + g.gpsAuthorizationBatch.checked - before[i + 1].gpsAuthorizationBatch.checked, 0),
      gpsBatchRejected: after.slice(1).reduce((t, g) => t + g.gpsAuthorizationBatch.rejected, 0),
      gpsBatchFailures: after.slice(1).reduce((t, g) => t + g.gpsAuthorizationBatch.failures, 0),
      schedulerLagMaxMs: Math.max(...results.map((r) => r.schedulerLagMax)),
    };
    console.log(JSON.stringify(run, null, 2));
    assert.equal(run.sent, n * rounds);
    assert.equal(run.wrongRide + run.duplicate + run.disconnects + run.connectionErrors, 0);
    assert(after.every((g) => g.riderLiveReady));
    assert.deepEqual(after.map((g) => g.connectedSockets), [0, n, n]);
    assert.equal(run.gpsBatchRejected + run.gpsBatchFailures, 0);
    assert.equal(run.gpsBatchIds, run.sent);
    assert.equal(run.all.n, run.sent, "undelivered GPS updates");
  } finally {
    for (const child of children) if (child.connected) child.send({ kind: "stop" }, () => {});
    const killer = setTimeout(() => {
      for (const child of children) if (child.exitCode === null) child.kill();
    }, 3000);
    killer.unref();
    await stage.close();
  }
}
await (process.argv[2] === "clients" ? clients() : main());
