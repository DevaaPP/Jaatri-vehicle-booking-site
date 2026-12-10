# Rider GPS relay: Redis + MongoDB integration and load results

Run on 2026-12-10 UTC. Two actual Jaatri Socket.IO gateway processes shared a
fresh local Redis 7.2.10 and a single-node MongoDB 7.0.27 replica set on one
Linux host (Node 24.22.3, nine visible CPUs, ~9.7 GiB host-visible RAM).
Every ride had an authenticated synthetic driver and rider; half the pairs
were split between the processes. Each driver sent one fix every five seconds.
Each level used six staggered rounds (30 seconds) plus time to drain.

| Simultaneous rides | WebSocket clients | GPS delivered | All p95 | Cross-gateway p95 | MongoDB queries in the drive window |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 1,000 | 2,000 | 6,000 / 6,000 | 24.24 ms | 24.86 ms | 6,000 |
| 5,000 | 10,000 | 30,000 / 30,000 | 28.38 ms | 29.42 ms | 30,000 |
| 10,000 | 20,000 | 60,000 / 60,000 | 55.44 ms | 53.89 ms | 60,000 |

No duplicates, wrong-ride deliveries, connection errors, or disconnects were
observed. The final 10,000-ride repeat had 83.97 ms p99 and 113.2 ms max. An
earlier 10,000-ride run of this relay work also delivered all 60,000 updates with
78.47 ms p95. Local latency varies across runs; it measures driver emit to
rider callback, not a rendered map or WAN latency.

A separate integration run verified the gateway-restart path: the rider
connected to the restarted process, received a fresh authorized booking snapshot
followed by the most recent persisted GPS point, and then received a new
position. The cached point retained its original timestamp and accumulated age.
A different rider received no GPS for the booking. Stale and out-of-order
samples, double delivery, and post-completion updates were checked. MongoDB
change streams delivered the terminal state. The gateway suite passed 31 tests.
The Next.js production build, including TypeScript, passed with rider push
enabled. The 390px Chromium fixture passed: replayed old GPS showed “Last known location,”
driver geolocation moved the rider marker, and the rider issued zero HTTP status
reads across idle tracking, reconnect, stream recovery and cancellation. This
browser fixture used loopback transport; physical phones and the hosted topology
are separate gates.

The largest run measured **60,000 MongoDB queries for 60,000 GPS updates**,
approximately 2,000 lookups/s at this cadence. This is an important hosted
capacity constraint. The run used local TCP, one Redis node, one Mongo replica
member, no real users, and did not exercise a hosted load balancer. It does not
establish production capacity. No staging or production hosting settings were
changed. Run a longer hosted soak, measure Mongo throughput and pool
saturation, and validate Redis recovery and non-tracking socket features before
scaling production.

See the [local reproduction commands and rollout gates](../architecture/rider-live-push.md#isolated-integration-and-load-verification).

<details>
<summary>Raw results</summary>

```json
[
  {
    "rides": 1000,
    "sockets": [
      1000,
      1000
    ],
    "setupSeconds": 5.21,
    "rounds": 6,
    "intervalMs": 5000,
    "seconds": 30,
    "sent": 6000,
    "same": {
      "n": 3000,
      "p50": 4.13,
      "p95": 22.61,
      "p99": 51.84,
      "max": 159.34
    },
    "cross": {
      "n": 3000,
      "p50": 4.42,
      "p95": 24.86,
      "p99": 53.29,
      "max": 159.2
    },
    "all": {
      "n": 6000,
      "p50": 4.26,
      "p95": 24.24,
      "p99": 52.55,
      "max": 159.34
    },
    "duplicate": 0,
    "wrongRide": 0,
    "connectionErrors": 0,
    "disconnects": 0,
    "mongoQueriesDuringRun": 6000,
    "schedulerLagMaxMs": 94
  },
  {
    "rides": 5000,
    "sockets": [
      5000,
      5000
    ],
    "setupSeconds": 13.87,
    "rounds": 6,
    "intervalMs": 5000,
    "seconds": 30,
    "sent": 30000,
    "same": {
      "n": 15000,
      "p50": 11.37,
      "p95": 27.43,
      "p99": 47.32,
      "max": 122.48
    },
    "cross": {
      "n": 15000,
      "p50": 12.5,
      "p95": 29.42,
      "p99": 48.93,
      "max": 103.83
    },
    "all": {
      "n": 30000,
      "p50": 11.98,
      "p95": 28.38,
      "p99": 48.53,
      "max": 122.48
    },
    "duplicate": 0,
    "wrongRide": 0,
    "connectionErrors": 0,
    "disconnects": 0,
    "mongoQueriesDuringRun": 30000,
    "schedulerLagMaxMs": 40
  },
  {
    "rides": 10000,
    "sockets": [
      10000,
      10000
    ],
    "setupSeconds": 23.45,
    "rounds": 6,
    "intervalMs": 5000,
    "seconds": 30,
    "sent": 60000,
    "same": {
      "n": 30000,
      "p50": 30.05,
      "p95": 55.78,
      "p99": 73.43,
      "max": 108.06
    },
    "cross": {
      "n": 30000,
      "p50": 27.81,
      "p95": 53.89,
      "p99": 88.11,
      "max": 113.2
    },
    "all": {
      "n": 60000,
      "p50": 29.04,
      "p95": 55.44,
      "p99": 83.97,
      "max": 113.2
    },
    "duplicate": 0,
    "wrongRide": 0,
    "connectionErrors": 0,
    "disconnects": 0,
    "mongoQueriesDuringRun": 60000,
    "schedulerLagMaxMs": 81
  }
]
```

</details>
