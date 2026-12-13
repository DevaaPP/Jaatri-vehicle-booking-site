import assert from "node:assert/strict";
import { setTimeout as wait } from "node:timers/promises";
import { io } from "socket.io-client";
import { ObjectId } from "mongodb";
import { eventually, signUser, startServices, toBookingId, toUserId } from "./tracking-staging-services.mjs";

const stage = await startServices(2);
const sockets = [];
const staleAgeMs = 21_000;
try {
  const [primary, a, b] = await Promise.all([
    stage.startGateway({ batch: true }),
    stage.startGateway({ mode: "rider-tracking" }),
    stage.startGateway({ mode: "rider-tracking" }),
  ]);
  for (const g of [a, b]) {
    assert.equal((await fetch(g.baseUrl + "/readyz")).status, 200);
    assert.equal((await fetch(g.baseUrl + "/emit", { method: "POST" })).status, 404);
    assert.equal((await fetch(g.baseUrl + "/api/otp/health")).status, 404);
  }
  const blockedRoot = io(a.baseUrl, { transports: ["websocket"], reconnection: false, forceNew: true });
  sockets.push(blockedRoot);
  const rootError = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Root namespace was not rejected")), 5000);
    blockedRoot.once("connect_error", (e) => { clearTimeout(timer); resolve(e); });
  });
  assert.match(rootError.message, /Only tracking namespaces/);
  const bookingId = toBookingId(0);
  const connect = (g, namespace, role, n = 0) => {
    const token = signUser(stage.secret, toUserId(n, role));
    const socket = io(g.baseUrl + namespace, { auth: { token, bookingId },
      transports: ["websocket"], reconnection: false, forceNew: true });
    const events = [];
    socket.onAny((event, data) => events.push({ event, data }));
    sockets.push(socket);
    return { socket, events, all: (name) => events.filter((e) => e.event === name).map((e) => e.data) };
  };
  const driver = connect(a, "/driver-gps", "driver");
  const notADriver = connect(a, "/driver-gps", "rider");
  const legacy = connect(primary, "", "rider");
  const driverDenied = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Rider was not rejected from GPS ingress")), 5000);
    notADriver.socket.once("connect_error", (e) => { clearTimeout(timer); resolve(e); });
  });
  assert.match(driverDenied.message, /Driver sign-in required/);
  await eventually(() => legacy.socket.connected, "legacy rider connected to primary");
  const joined = await legacy.socket.timeout(5000).emitWithAck("join-booking", { bookingId });
  assert.equal(joined.success, true);
  const rider = connect(b, "/rider-live", "rider");
  const other = connect(b, "/rider-live", "rider", 1);
  await eventually(() => driver.socket.connected && rider.all("ride-snapshot").length &&
    other.events.some((e) => e.event === "ride-feed-ended"), "authorized snapshot and unrelated rider denial");
  const send = (latitude, sampleAgeMs = 0) => driver.socket.emit("driver-location-update",
    { bookingId, latitude, longitude: 0, sampleAgeMs });
  send(21);
  const first = await eventually(() => rider.all("ride-driver-position").find((p) => p.latitude === 21), "cross-gateway position");
  await eventually(() => legacy.all("driver-location").some((p) => p.latitude === 21), "legacy participant bridge");
  await wait(150);
  assert.equal(legacy.all("driver-location").length, 1);
  assert.equal(rider.all("ride-driver-position").length, 1, "no broker echo duplicate");
  assert.equal(other.all("ride-driver-position").length, 0, "other rider did not receive GPS");

  await b.stop();
  await eventually(() => !rider.socket.connected, "restart disconnected the rider");
  await wait(900);
  send(22, 8000);
  await wait(900);
  const cachedRaw = await eventually(async () => {
    const raw = await stage.redis.get(`${stage.prefix}:rider-gps:v1:${bookingId}:${toUserId(0, "rider")}:${toUserId(0, "driver")}`);
    return JSON.parse(raw ?? "null")?.latitude === 21 && raw;
  }, "older sample did not overwrite newer cache");
  assert.equal(JSON.parse(cachedRaw).timestamp, first.timestamp);
  const resumed = connect(a, "/rider-live", "rider");
  const replay = await eventually(() => resumed.all("ride-driver-position").find((p) => p.latitude === 21), "reconnect snapshot position");
  assert.equal(replay.timestamp, first.timestamp);
  assert.ok(replay.ageMs > first.ageMs, "a reconnect must not reset location age");
  assert.ok(resumed.events.findIndex((e) => e.event === "ride-snapshot") <
    resumed.events.findIndex((e) => e.event === "ride-driver-position"), "snapshot precedes replay");
  send(23, staleAgeMs);
  await wait(900); // Exercise the freshness check, not the socket rate limiter.
  send(24);
  await eventually(() => resumed.all("ride-driver-position").find((p) => p.latitude === 24), "fresh GPS after restart");
  assert.ok(!resumed.all("ride-driver-position").some((p) => p.latitude === 23), "stale sample was dropped");
  // A broker outage must disable only tracking readiness; dispatch/OTP stay
  // routable on the primary, and the client is explicitly told to reconnect.
  await stage.stopRedis();
  await eventually(async () => (await fetch(a.baseUrl + "/readyz")).status === 503, "tracking drained on Redis outage");
  assert.equal((await fetch(primary.baseUrl + "/readyz")).status, 200);
  await eventually(() => resumed.events.filter(e => e.event === "ride-feed-waiting").length >= 2, "rider notified of loss");
  stage.startRedis();
  await eventually(async () => (await fetch(a.baseUrl + "/readyz")).status === 200, "tracking recovered Redis subscription");
  await eventually(() => resumed.all("ride-snapshot").length >= 2, "rider reseeded after Redis recovered");
  await wait(900);
  send(26);
  await eventually(() => resumed.all("ride-driver-position").some((p) => p.latitude === 26), "fresh GPS after Redis recovery");
  await stage.db.collection("bookings").updateOne({ _id: new ObjectId(bookingId) }, { $set: { status: "completed" } });
  await eventually(() => resumed.all("ride-snapshot").some((s) => s.status === "completed"), "terminal ride via change stream");
  await wait(900);
  send(25);
  await wait(250);
  assert.ok(!resumed.all("ride-driver-position").some((p) => p.latitude === 25), "terminal ride blocked further GPS");
  console.log("PASS: primary + two GPS/rider gateways, legacy room bridge, role isolation, owner-only delivery, replica failover, original GPS age, stale/out-of-order rejection, Redis outage and recovery, Mongo terminal transition");
} finally {
  for (const socket of sockets) socket.disconnect();
  await stage.close();
}
