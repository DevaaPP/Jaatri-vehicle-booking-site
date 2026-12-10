# Two tracking gateway capacity check

On 2026-12-10, one synthetic driver and one synthetic rider per booking held
20,000 actual Socket.IO WebSocket connections, with 10,000 per tracking gateway.
The driver and rider for every booking used different nodes. An isolated
primary was running for compatibility but had no control-plane load during
this throughput run. Redis 7.2.10 and MongoDB 7.0.27 (single-member replica set)
ran on the same Linux host as the two gateways and load clients.

- 10,000 rides, six updates per ride every 30 seconds, 90 seconds total.
- **180,000/180,000 positions delivered**, with no wrong-ride events,
  duplicates, disconnects or connection errors during the measured run.
- **35.11 ms p95**, 50.23 ms p99, and 140.98 ms maximum from driver emit
  to the rider callback (not live mobile or map-render latency).
- **1,806 MongoDB queries** for 180,000 checked booking IDs: about 20 database
  query commands per second instead of about 2,000 unbatched lookups per second
  at the same offered rate. Query coalescing reduced round trips, not the
  magnitude of the assignment data checked. No batch overflow or read failure.
- The separate local integration test passed replica failover with the GPS age
  preserved, Redis stop/restart with tracking readiness degrading and
  recovering, primary readiness maintained, legacy room delivery, private
  endpoint isolation, unrelated-rider rejection and Mongo-driven completion.

Smoke and load tools create new loopback-only synthetic services. They
never call a live endpoint, book a ride, or send OTPs. The measured run used
deterministic opposite-node assignments, not a hosted load balancer. The
first local attempts showed dropped connections while running on a resource-
constrained fixture; the recorded run used dedicated ingress on both trackers
and a workspace-backed scratch database. The results do not establish control-
plane throughput or 10,000-ride hosted capacity. Verify hosted network and
provider limits, and run a longer soak and live-like primary traffic in
isolated staging before activating the [rollout](../operations/two-tracking-gateways.md).

<details>
<summary>Raw load output</summary>

```json
{
  "rides": 10000,
  "sockets": [
    0,
    10000,
    10000
  ],
  "setupSeconds": 17.83,
  "rounds": 18,
  "intervalMs": 5000,
  "seconds": 90,
  "sent": 180000,
  "same": {
    "n": 0,
    "p50": null,
    "p95": null,
    "p99": null,
    "max": null
  },
  "cross": {
    "n": 180000,
    "p50": 30.16,
    "p95": 35.11,
    "p99": 50.23,
    "max": 140.98
  },
  "all": {
    "n": 180000,
    "p50": 30.16,
    "p95": 35.11,
    "p99": 50.23,
    "max": 140.98
  },
  "duplicate": 0,
  "wrongRide": 0,
  "connectionErrors": 0,
  "disconnects": 0,
  "mongoQueriesDuringRun": 1806,
  "gpsBatchReads": 1806,
  "gpsBatchIds": 180000,
  "gpsBatchRejected": 0,
  "gpsBatchFailures": 0,
  "schedulerLagMaxMs": 76
}
```

</details>
