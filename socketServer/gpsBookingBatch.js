// Coalesce concurrent authorization reads without caching a driver's authority
// across flushes. Every accepted update uses a fresh, indexed Mongo lookup.
export function makeGpsBookingBatch({ readMany, windowMs = 25, batchSize = 128,
  maxWaiting = 4096, maxInFlight = 2, onError = console.error }) {
  let queue = new Map();
  let waiting = 0, inFlight = 0, timer, stopped = false;
  let reads = 0, checked = 0, rejected = 0, failures = 0, warnedAt = 0;

  function schedule() {
    if (stopped || timer || !waiting || inFlight >= maxInFlight) return;
    timer = setTimeout(flush, queue.size >= batchSize ? 0 : windowMs);
  }

  function flush() {
    clearTimeout(timer);
    timer = undefined;
    if (stopped || !waiting || inFlight >= maxInFlight) return;
    const group = [];
    for (const [id, resolvers] of queue) {
      group.push([id, resolvers]);
      queue.delete(id);
      waiting -= resolvers.length;
      if (group.length === batchSize) break;
    }
    inFlight++;
    reads++;
    checked += group.length;
    void (async () => {
      try {
        const rows = await readMany(group.map(([id]) => id));
        const indexed = new Map(rows.map((booking) => [String(booking._id), booking]));
        for (const [id, resolvers] of group) {
          const result = stopped ? null : indexed.get(id) ?? null;
          for (const resolve of resolvers) resolve(result);
        }
      } catch (error) {
        failures++;
        if (Date.now() - warnedAt > 10_000) {
          warnedAt = Date.now();
          onError("[gps-auth] booking batch failed", error?.name);
        }
        // Don't reuse an old result or switch to unbounded point queries.
        for (const [, resolvers] of group) for (const resolve of resolvers) resolve(null);
      } finally {
        inFlight--;
        schedule();
      }
    })();
    schedule();
  }

  return {
    find(id) {
      if (stopped || waiting >= maxWaiting) {
        rejected++;
        return Promise.resolve(null);
      }
      return new Promise((resolve) => {
        const entry = queue.get(id);
        if (entry) entry.push(resolve);
        else queue.set(id, [resolve]);
        waiting++;
        if (queue.size === batchSize && inFlight < maxInFlight) {
          flush();
        } else {
          schedule();
        }
      });
    },
    stats: () => ({ reads, checked, waiting, inFlight, rejected, failures }),
    stop() {
      stopped = true;
      clearTimeout(timer);
      for (const resolvers of queue.values()) for (const resolve of resolvers) resolve(null);
      queue = new Map();
      waiting = 0;
    },
  };
}
