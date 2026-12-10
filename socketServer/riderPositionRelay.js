import { createClient } from "@redis/client";

const ttlMs = 90_000;
const maxAgeMs = 20_000;
const maxFutureMs = 5_000;
const id = /^[a-f0-9]{24}$/;

// Save and fan out the same point atomically. The high-water mark is scoped to
// the booking and assigned participants: late packets for a former driver
// cannot replace the latest point of their replacement.
const publishLatest = `
local previous = redis.call("GET", KEYS[1])
if previous and cjson.decode(previous).timestamp >= tonumber(ARGV[1]) then
  return 0
end
redis.call("PSETEX", KEYS[1], ARGV[2], ARGV[3])
redis.call("PUBLISH", ARGV[4], ARGV[3])
return 1
`;

export function makeRiderPositionRelay({ url, prefix, onPosition, onReady, onError = console.error }) {
  if (!/^rediss?:\/\//.test(url ?? "") || !/^[a-z0-9:_-]{1,64}$/i.test(prefix ?? "")) {
    throw new Error("Rider GPS relay requires a Redis TCP URL and an environment-specific prefix");
  }

  const publisher = createClient({
    url, disableOfflineQueue: true, commandsQueueMaxLength: 4000,
    socket: { connectTimeout: 3000 },
  });
  const subscriber = publisher.duplicate();
  const channel = `${prefix}:rider-gps:v1`;
  const key = (bookingId, ownerId, driverId) => `${channel}:${bookingId}:${ownerId}:${driverId}`;
  let ready = false, subscribed = false, stopped = false;
  let lastWarn = 0;
  function warn(error) {
    const now = Date.now();
    if (now - lastWarn >= 10_000) {
      lastWarn = now;
      onError("[rider-gps] Redis relay unavailable", error?.name);
    }
  }
  function refreshReady() {
    const next = !stopped && subscribed && publisher.isReady && subscriber.isReady;
    if (next !== ready) {
      ready = next;
      onReady(ready);
    }
  }
  for (const client of [publisher, subscriber]) {
    client.on("ready", refreshReady);
    client.on("reconnecting", refreshReady);
    client.on("end", refreshReady);
    client.on("error", (error) => { refreshReady(); warn(error); });
  }

  function decode(raw) {
    if (!raw) return null;
    let p;
    try { p = JSON.parse(raw); } catch { return null; }
    if (!p || ![p.bookingId, p.ownerId, p.driverId].every((value) => typeof value === "string" && id.test(value)) ||
        !Number.isFinite(p.latitude) || Math.abs(p.latitude) > 90 ||
        !Number.isFinite(p.longitude) || Math.abs(p.longitude) > 180 ||
        !Number.isSafeInteger(p.timestamp) || p.timestamp <= 0 || p.timestamp > Date.now() + maxFutureMs) return null;
    return p;
  }

  async function start() {
    if (stopped) return;
    try {
      await Promise.all([publisher.connect(), subscriber.connect()]);
      if (stopped) return;
      await subscriber.subscribe(channel, (raw) => {
        const p = decode(raw);
        if (ready && p && Date.now() - p.timestamp <= maxAgeMs) onPosition(p);
      });
      subscribed = true;
      refreshReady();
    } catch (error) {
      if (!stopped) warn(error);
    }
  }
  const command = () => publisher.withCommandOptions({ abortSignal: AbortSignal.timeout(1500) });
  return {
    get ready() { return ready; },
    start,
    async stop() {
      stopped = true;
      refreshReady();
      for (const client of [subscriber, publisher]) if (client.isOpen) client.destroy();
    },
    async publish(bookingId, booking, point, { forwardLegacy = false } = {}) {
      if (!ready) return false;
      const raw = JSON.stringify({
        bookingId, ownerId: String(booking.user ?? ""), driverId: String(booking.driver ?? ""),
        latitude: point.latitude, longitude: point.longitude, timestamp: point.timestamp,
        forwardLegacy: forwardLegacy === true,
      });
      const p = decode(raw);
      if (!p || Date.now() - p.timestamp > maxAgeMs) return false;
      try {
        return Boolean(await command().eval(publishLatest, {
          keys: [key(p.bookingId, p.ownerId, p.driverId)],
          arguments: [String(p.timestamp), String(ttlMs), raw, channel],
        }));
      } catch (error) {
        warn(error);
        return false;
      }
    },
    async readLatest(bookingId, ownerId, driverId) {
      if (!ready || !id.test(bookingId) || !id.test(ownerId) || !id.test(driverId)) return null;
      const p = decode(await command().get(key(bookingId, ownerId, driverId)));
      return p?.bookingId === bookingId && p.ownerId === ownerId && p.driverId === driverId ? p : null;
    },
  };
}
