import { isTerminalBookingStatus } from "./trackingSecurity.js";

// One stream per gateway, not one timer, database watch or HTTP poll per rider.
// Lifecycle reads are serialized per booking so reconnect snapshots cannot
// overtake a newer state on the same socket. GPS goes straight to subscribers.
export const riderLiveFields = [
  "status", "paymentStatus", "fare", "driver", "vehicle", "driverMobileNumber",
  "pickupOtp", "dropOtp", "safetyStatus", "isPanicActive", "panicActivatedAt",
  "acceptedAt", "startedAt", "completedAt", "estimatedDropoffTime", "actualDropoffTime",
  "cancelledAt", "cancelledBy", "cancellationReason", "cancellationFee",
  "cancellationFeeApplied", "walletAmountPaid", "cashAmountDue", "stops",
];
const fieldPattern = new RegExp(`^(?:${[...riderLiveFields, "user"].join("|")})(?:\\.|$)`);
export const riderLivePipeline = [{
  $match: {
    $or: [
      { operationType: { $in: ["delete", "replace", "insert", "invalidate", "drop", "rename"] } },
      {
        operationType: "update",
        $expr: { $anyElementTrue: [{ $map: {
          input: { $concatArrays: [
            { $map: { input: { $objectToArray: "$updateDescription.updatedFields" }, as: "field", in: "$$field.k" } },
            { $ifNull: ["$updateDescription.removedFields", []] },
          ] },
          as: "field",
          in: { $regexMatch: { input: "$$field", regex: fieldPattern } },
        } }] },
      },
    ],
  },
}, { $project: { documentKey: 1, operationType: 1 } }];

export function makeRiderLiveFeed({ readSnapshot, openStream, readLatestPosition, retryMs = 3_000, onError = console.error }) {
  const tracks = new Map();
  let ready = false;
  let positionReady = !readLatestPosition;
  const deliverable = () => ready && positionReady && !stopped;
  let stopped = false;
  let cursor;
  let timer;
  let generation = 0;
  let started = false;
  let failures = 0;

  function untrack(entry, socket) {
    entry.subscriptions.delete(socket);
    if (entry.subscriptions.size === 0 && tracks.get(entry.id) === entry) tracks.delete(entry.id);
  }

  function queueRefresh(entry) {
    // Coalesce events before the read starts, never during it: another write
    // while the read is in flight must be checked on the next pass.
    if (entry.queued) return entry.work;
    entry.queued = true;
    entry.work = entry.work.then(async () => {
      entry.queued = false;
      if (!deliverable() || !entry.subscriptions.size) return;
      const epoch = generation;
      // New arrivals are seeded by the next queued read, not by one that
      // began before their ownership could be considered.
      const subscribers = [...entry.subscriptions];
      try {
        const booking = await readSnapshot(entry.id, new Set(subscribers.map(([, userId]) => userId)));
        const active = booking?.driverId && !isTerminalBookingStatus(booking.snapshot.status);
        let latest = null;
        if (active && readLatestPosition) {
          try { latest = await readLatestPosition(entry.id, booking.ownerId, booking.driverId); }
          catch (error) { onError("[rider-live] latest position read failed", error?.name); }
        }
        if (!deliverable() || epoch !== generation) return;
        entry.driverId = active ? booking.driverId : null;
        entry.ownerId = booking?.ownerId ?? null;
        if (entry.lastGps?.driverId !== entry.driverId || entry.lastGps?.ownerId !== entry.ownerId) {
          entry.lastGps = null;
        }
        if (latest && (!entry.lastGps || latest.timestamp > entry.lastGps.point.timestamp)) {
          rememberPosition(entry, booking.ownerId, booking.driverId, latest);
        }
        for (const [socket, userId] of subscribers) {
          if (entry.subscriptions.get(socket) !== userId) continue;
          if (!booking || booking.ownerId !== userId) {
            socket.emit("ride-feed-ended");
            untrack(entry, socket);
            continue;
          }
          socket.emit("ride-snapshot", booking.snapshot);
          if (isTerminalBookingStatus(booking.snapshot.status)) untrack(entry, socket);
        }
        if (entry.lastGps) {
          for (const [socket, userId] of subscribers) {
            if (entry.subscriptions.get(socket) === userId && entry.ownerId === userId) {
              emitPosition(socket, entry.lastGps.point);
            }
          }
        }
      } catch (error) {
        onError("[rider-live] snapshot read failed", error?.name);
        // A failed read could hide a terminal event. Reopen the stream
        // and reseed all riders instead of claiming the old state is current.
        if (epoch === generation) {
          setWaiting();
          void cursor?.close().catch(() => {});
        }
      }
    });
    return entry.work;
  }

  function emitPosition(socket, point) {
    // Send relative age so the rider's clock need not match the gateway's.
    socket.emit("ride-driver-position", { ...point, ageMs: Math.max(0, Date.now() - point.timestamp) });
  }

  function rememberPosition(entry, ownerId, driverId, point) {
    const payload = { bookingId: entry.id, latitude: point.latitude, longitude: point.longitude, timestamp: point.timestamp };
    entry.lastGps = { ownerId, driverId, point: payload };
    return payload;
  }

  function markWaiting() {
    generation++;
    for (const entry of tracks.values()) {
      entry.driverId = null;
      entry.ownerId = null;
      entry.lastGps = null;
      for (const socket of entry.subscriptions.keys()) socket.emit("ride-feed-waiting");
    }
  }

  function setWaiting() {
    ready = false;
    markWaiting();
  }

  async function run() {
    if (stopped) return;
    try {
      cursor = openStream();
      // Establish the cursor before declaring the feed healthy, then seed
      // subscriptions. Re-seeding covers stream resets and oplog gaps.
      let change = await cursor.tryNext();
      if (stopped || cursor.closed) return;
      ready = true;
      failures = 0;
      for (const entry of tracks.values()) void queueRefresh(entry);
      while (!stopped && ready) {
        if (change?.operationType && !change.documentKey?._id) break;
        const entry = change?.documentKey?._id && tracks.get(String(change.documentKey._id));
        if (entry) void queueRefresh(entry);
        change = await cursor.tryNext();
        if (cursor.closed) break;
      }
    } catch (error) {
      if (!stopped) onError("[rider-live] stream interrupted", error?.name);
    } finally {
      if (!stopped) setWaiting();
      try { await cursor?.close(); } catch {}
      cursor = undefined;
      if (!stopped) {
        timer = setTimeout(run, Math.min(30_000, retryMs * 2 ** Math.min(failures++, 4)));
        timer.unref?.();
      }
    }
  }

  return {
    get isReady() { return deliverable(); },
    setPositionReady(value) {
      if (positionReady === value || stopped) return;
      positionReady = value;
      if (!value) markWaiting();
      else for (const entry of tracks.values()) void queueRefresh(entry);
    },
    start() { if (!started) { started = true; void run(); } },
    async stop() {
      stopped = true;
      clearTimeout(timer);
      await cursor?.close().catch(() => {});
      tracks.clear();
    },
    subscribe(socket, id, userId) {
      let entry = tracks.get(id);
      if (!entry) {
        entry = { id, subscriptions: new Map(), work: Promise.resolve(), queued: false, driverId: null, ownerId: null, lastGps: null };
        tracks.set(id, entry);
      }
      entry.subscriptions.set(socket, userId);
      socket.once("disconnect", () => untrack(entry, socket));
      socket.emit("ride-feed-waiting");
      if (deliverable()) void queueRefresh(entry);
    },
    publishPosition(id, booking, point) {
      const entry = tracks.get(id);
      const driverId = booking?.driver ? String(booking.driver) : null;
      const ownerId = booking?.user ? String(booking.user) : null;
      if (!deliverable() || !entry || !ownerId || !driverId || isTerminalBookingStatus(booking.status)) return;
      if (entry.ownerId && entry.ownerId !== ownerId) return;
      if (entry.driverId && entry.driverId !== driverId) return;
      if (entry.lastGps && entry.lastGps.ownerId === ownerId && entry.lastGps.driverId === driverId &&
          point.timestamp <= entry.lastGps.point.timestamp) return;
      const payload = rememberPosition(entry, ownerId, driverId, point);
      if (entry.driverId !== driverId || entry.ownerId !== ownerId) return;
      for (const [socket, userId] of entry.subscriptions) {
        if (ownerId === userId) emitPosition(socket, payload);
      }
    },
  };
}
