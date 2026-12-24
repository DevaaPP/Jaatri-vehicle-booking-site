import assert from "node:assert/strict";
import { fork } from "node:child_process";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { availableParallelism, totalmem } from "node:os";
import { resolve } from "node:path";
import { performance } from "node:perf_hooks";
import { promisify } from "node:util";
import { setTimeout as wait } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { installLiveGpsHandler } from "../rideEventPolicy.js";
import { makeRiderLiveFeed } from "../riderLiveFeed.js";

const require = createRequire(process.env.BENCH_DEPS_DIR
  ? resolve(process.env.BENCH_DEPS_DIR, "package.json")
  : import.meta.url);
const { Server } = require("socket.io");
const { io: connect } = require("socket.io-client");
const clock = () => performance.timeOrigin + performance.now();
const intervalMs = 5000;
const buckets = 100;
const settleMs = 2500;
const clientWorkers = 8;
const self = fileURLToPath(import.meta.url);
const status = "started";
const ride = (id) => ({
  id, driver: `driver-${id}`, user: `rider-${id}`, status,
});
const toId = (i) => i.toString(16).padStart(24, "0");

async function gateway() {
  const http = createServer();
  const io = new Server(http, { transports: ["websocket"], pingInterval: 25000, pingTimeout: 20000 });
  let unblock;
  let closed = false;
  let first = true;
  let relay = false;
  let peakRss = 0, peakClients = 0;
  const counts = { lookup: 0, snapshots: 0, out: 0, in: 0 };
  const meter = setInterval(() => {
    peakRss = Math.max(peakRss, process.memoryUsage.rss());
    peakClients = Math.max(peakClients, io.engine.clientsCount);
  }, 200);
  meter.unref();
  const feed = makeRiderLiveFeed({
    openStream: () => ({
      get closed() { return closed; },
      async tryNext() {
        if (first) { first = false; return null; }
        return new Promise((done) => { unblock = done; });
      },
      async close() { closed = true; unblock?.(null); },
    }),
    async readSnapshot(id) {
      counts.snapshots++;
      const b = ride(id);
      return { ownerId: b.user, driverId: b.driver, snapshot: { bookingId: id, status } };
    },
  });
  feed.start();
  io.of("/rider-live").on("connection", (socket) => {
    const { id } = socket.handshake.auth;
    feed.subscribe(socket, id, ride(id).user);
  });
  io.on("connection", (socket) => {
    socket.userId = ride(socket.handshake.auth.id).driver;
    installLiveGpsHandler(socket, {
      canonicalBookingId: (id) => typeof id === "string" && /^[a-f0-9]{24}$/.test(id) ? id : null,
      async findBooking(id) { counts.lookup++; return ride(id); },
      publish(id, event, point, from, booking) {
        feed.publishPosition(id, booking, point);
        if (relay) {
          counts.out++;
          process.send({ kind: "position", id, point });
        }
      },
      revokeObservers: async () => {},
    });
  });
  process.on("message", async (m) => {
    if (m.kind === "position") {
      counts.in++;
      feed.publishPosition(m.id, ride(m.id), m.point);
    } else if (m.kind === "configure") {
      relay = m.relay;
      process.send({ kind: "configured", sockets: io.engine.clientsCount });
    } else if (m.kind === "stats") {
      process.send({ kind: "stats", peakRss, peakClients, ...counts, sockets: io.engine.clientsCount });
    } else if (m.kind === "stop") {
      await feed.stop();
      await io.close();
      process.exit(0);
    }
  });
  await promisify(http.listen.bind(http))(0, "127.0.0.1");
  process.send({ kind: "ready", port: http.address().port });
}

async function clients() {
  const sockets = [];
  const drivers = [];
  const riders = [];
  let ports, errors = 0, disconnected = 0, phase;
  const dial = (port, namespace, id) => {
    const socket = connect(`http://127.0.0.1:${port}${namespace}`, {
      auth: { id }, forceNew: true, transports: ["websocket"], reconnection: false, timeout: 15000,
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
    const socket = dial(ports[node], "/rider-live", entry.id);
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
        ports = m.ports;
        for (let start = m.start; start < m.end; start += 35) {
          const jobs = [];
          for (let i = start; i < Math.min(m.end, start + 35); i++) {
            const id = toId(i);
            const driverNode = i % 2, cross = Math.floor(i / 2) % 2 === 0;
            const entry = { id, driverNode, cross, sent: [], seen: new Set() };
            const d = dial(ports[driverNode], "", id);
            d.on("disconnect", () => disconnected++);
            d.on("connect_error", () => errors++);
            drivers.push(d);
            riders.push(entry);
            jobs.push(gate(d, "connect"), openRider(entry, cross ? 1 - driverNode : driverNode));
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
      const timer = setTimeout(() => error(new Error(`Worker timeout for ${kind}`)), 100000);
      child.on("message", read);
      child.once("exit", exit);
      child.once("error", error);
      if (sent) child.send(sent, (e) => { if (e) error(e); });
    });
  }
  try {
    const gateways = [startChild("gateway"), startChild("gateway")];
    const ports = (await Promise.all(gateways.map((g) => expect(g, "ready")))).map((r) => r.port);
    gateways.forEach((g, i) => g.on("message", (m) => {
      if (m.kind === "position") {
        const peer = gateways[1 - i];
        if (peer.connected) peer.send(m);
      }
    }));
    const workers = Array.from({ length: clientWorkers }, () => startChild("clients"));
    const begin = Date.now();
    const perWorker = n / clientWorkers;
    await Promise.all(workers.map((w, i) => expect(w, "clients-ready", {
      kind: "setup", ports, start: i * perWorker, end: (i + 1) * perWorker,
    })));
    const setupSeconds = +((Date.now() - begin) / 1000).toFixed(2);
    const runs = [];
    for (const [relay, tag, rounds] of [[false, 10, 2], [true, 20, 6]]) {
      const connected = await Promise.all(gateways.map((g) => expect(g, "configured", { kind: "configure", relay })));
      assert.equal(connected.reduce((sum, g) => sum + g.sockets, 0), n * 2);
      const start = Date.now() + 750;
      const results = await Promise.all(workers.map((w) => expect(w, "result", { kind: "run", tag, rounds, start })));
      const sum = (key) => results.reduce((p, r) => p + r[key], 0);
      assert.equal(sum("sent"), n * rounds);
      const run = {
        relay, rounds, seconds: rounds * intervalMs / 1000, sent: sum("sent"),
        sockets: connected.map((g) => g.sockets),
        same: distribution(results.flatMap((r) => r.same)),
        cross: distribution(results.flatMap((r) => r.cross)),
        all: distribution(results.flatMap((r) => [...r.same, ...r.cross])),
        duplicate: sum("duplicates"), wrongRide: sum("wrongRide"),
        connectionErrors: sum("errors"), disconnects: sum("disconnected"),
        schedulerLagMaxMs: Math.max(...results.map((r) => r.schedulerLagMax)),
      };
      runs.push(run);
      console.error(JSON.stringify(run));
      assert.equal(run.wrongRide + run.duplicate + run.disconnects + run.connectionErrors, 0);
      if (!relay) assert.equal(run.cross.n, 0);
    }
    const gatewayStats = await Promise.all(gateways.map((g) => expect(g, "stats", { kind: "stats" })));
    assert.equal(gatewayStats.reduce((sum, g) => sum + g.lookup, 0), runs.reduce((sum, run) => sum + run.sent, 0));
    console.log(JSON.stringify({
      rides: n, node: process.version, platform: process.platform, arch: process.arch,
      socketIo: require("socket.io/package.json").version,
      socketIoClient: require("socket.io-client/package.json").version,
      availableCpu: availableParallelism(), totalRamMiB: Math.round(totalmem() / 2 ** 20),
      setupSeconds, intervalMs, settleMs, clientWorkers, runs, gatewayStats,
    }, null, 2));
  } finally {
    for (const child of children) if (child.connected) child.send({ kind: "stop" }, () => {});
    const killer = setTimeout(() => {
      for (const child of children) if (child.exitCode === null) child.kill();
    }, 3000);
    killer.unref();
  }
}
const role = process.argv[2];
await (role === "gateway" ? gateway() : role === "clients" ? clients() : main());
