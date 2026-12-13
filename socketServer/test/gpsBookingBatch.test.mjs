import assert from "node:assert/strict";
import { test } from "node:test";
import { makeGpsBookingBatch } from "../gpsBookingBatch.js";

test("coalesces distinct indexed IDs and shares duplicates only within one batch", async () => {
  const calls = [];
  let status = "started";
  const batch = makeGpsBookingBatch({ windowMs: 5, async readMany(ids) {
    calls.push(ids);
    return ids.filter(id => id !== "missing").map(_id => ({ _id, status }));
  } });
  try {
    const [a, b, same, missing] = await Promise.all(["a", "b", "a", "missing"].map(id => batch.find(id)));
    assert.deepEqual(calls, [["a", "b", "missing"]]);
    assert.equal(a, same);
    assert.equal(b._id, "b");
    assert.equal(missing, null);
    status = "completed";
    assert.equal((await batch.find("a")).status, "completed", "no stale authorization across flushes");
    assert.deepEqual(calls, [["a", "b", "missing"], ["a"]]);
  } finally { batch.stop(); }
});

test("bounds concurrent queries and fails closed for overflow, DB errors and shutdown", async () => {
  const queries = [];
  const batch = makeGpsBookingBatch({ windowMs: 2, batchSize: 1, maxWaiting: 2, maxInFlight: 1,
    readMany: ids => new Promise((resolve, reject) => queries.push({ ids, resolve, reject })),
    onError: () => {},
  });
  const a = batch.find("a"), b = batch.find("b"), c = batch.find("c");
  assert.equal(await batch.find("overflow"), null);
  assert.deepEqual(queries.map(q => q.ids), [["a"]]);
  queries[0].reject(new Error("DB unavailable"));
  assert.equal(await a, null);
  assert.equal(batch.stats().failures, 1);
  batch.stop();
  assert.deepEqual(await Promise.all([b, c]), [null, null]);
  assert.equal(await batch.find("stopped"), null);
  assert.equal(batch.stats().rejected, 2);
});

test("an in-flight response after shutdown cannot authorize GPS", async () => {
  let finish;
  const batch = makeGpsBookingBatch({ batchSize: 1, readMany: () => new Promise(resolve => { finish = resolve; }) });
  const a = batch.find("ride");
  batch.stop();
  finish([{ _id: "ride", status: "started" }]);
  assert.equal(await a, null);
});
