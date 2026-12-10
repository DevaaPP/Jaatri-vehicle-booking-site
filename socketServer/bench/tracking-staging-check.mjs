import assert from "node:assert/strict";
import { setTimeout as wait } from "node:timers/promises";
import { io } from "socket.io-client";
import { ObjectId } from "mongodb";
import { eventually, signUser, startServices, toBookingId, toUserId } from "./tracking-staging-services.mjs";

const stage = await startServices(2);
const sockets = [];
const staleAgeMs = 21_000;
try {
  const [a, b] = await Promise.all([stage.startGateway(), stage.startGateway()]);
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
  const driver = connect(a, "", "driver");
  const rider = connect(b, "/rider-live", "rider");
  const other = connect(b, "/rider-live", "rider", 1);
  await eventually(() => driver.socket.connected && rider.all("ride-snapshot").length &&
    other.events.some((e) => e.event === "ride-feed-ended"), "authorized snapshot and unrelated rider denial");
  const send = (latitude, sampleAgeMs = 0) => driver.socket.emit("driver-location-update",
    { bookingId, latitude, longitude: 0, sampleAgeMs });
  send(21);
  const first = await eventually(() => rider.all("ride-driver-position").find((p) => p.latitude === 21), "cross-gateway position");
  await wait(150);
  assert.equal(rider.all("ride-driver-position").length, 1, "no broker echo duplicate");
  assert.equal(other.all("ride-driver-position").length, 0, "other rider did not receive GPS");

  await b.stop();
  await eventually(() => !rider.socket.connected, "restart disconnected the rider");
  send(22, 8000);
  await wait(650);
  const cachedRaw = await eventually(async () => {
    const raw = await stage.redis.get(`${stage.prefix}:rider-gps:v1:${bookingId}:${toUserId(0, "rider")}:${toUserId(0, "driver")}`);
    return JSON.parse(raw ?? "null")?.latitude === 21 && raw;
  }, "older sample did not overwrite newer cache");
  assert.equal(JSON.parse(cachedRaw).timestamp, first.timestamp);
  const restarted = await stage.startGateway();
  const resumed = connect(restarted, "/rider-live", "rider");
  const replay = await eventually(() => resumed.all("ride-driver-position").find((p) => p.latitude === 21), "reconnect snapshot position");
  assert.equal(replay.timestamp, first.timestamp);
  assert.ok(replay.ageMs > first.ageMs, "a reconnect must not reset location age");
  assert.ok(resumed.events.findIndex((e) => e.event === "ride-snapshot") <
    resumed.events.findIndex((e) => e.event === "ride-driver-position"), "snapshot precedes replay");
  send(23, staleAgeMs);
  await wait(650); // Exercise the freshness check, not the socket rate limiter.
  send(24);
  await eventually(() => resumed.all("ride-driver-position").find((p) => p.latitude === 24), "fresh GPS after restart");
  assert.ok(!resumed.all("ride-driver-position").some((p) => p.latitude === 23), "stale sample was dropped");
  await stage.db.collection("bookings").updateOne({ _id: new ObjectId(bookingId) }, { $set: { status: "completed" } });
  await eventually(() => resumed.all("ride-snapshot").some((s) => s.status === "completed"), "terminal ride via change stream");
  await wait(650);
  send(25);
  await wait(250);
  assert.ok(!resumed.all("ride-driver-position").some((p) => p.latitude === 25), "terminal ride blocked further GPS");
  console.log("PASS: actual two gateways, cross-instance GPS, owner-only delivery, no duplicate, restart snapshot with original timestamp, stale/out-of-order sample rejection, Mongo terminal transition");
} finally {
  for (const socket of sockets) socket.disconnect();
  await stage.close();
}
