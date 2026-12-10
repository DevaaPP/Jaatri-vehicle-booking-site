# Jaatri rider tracking: 10,000 concurrent synthetic rides

**Run:** 2026-12-10 UTC · **Jaatri revision:** `dafd919e6195d232bef702050d77dce1cc69b592`

## Result

10,000 active synthetic rides, each with one rider and one driver, held 20,000 WebSocket connections across two local gateway processes. Half the rides had their driver and rider on the same gateway; half were split. Each driver sent one position every five seconds, staggered across the interval (~2,000 updates/s offered load).

| Configuration | Sent | Same gateway delivered | Cross-gateway delivered | Delivery p95 | Delivery p99 |
| --- | ---: | ---: | ---: | ---: | ---: |
| No relay, 10-second drive window | 20,000 | 10,000 / 10,000 | 0 / 10,000 | 4.43 ms | 7.83 ms |
| Local IPC relay, 30-second drive window | 60,000 | 30,000 / 30,000 | 30,000 / 30,000 | 6.04 ms | 11.07 ms |

With the relay, same-gateway p95 was 5.78 ms and cross-gateway p95 was 6.24 ms. The worst delivered update took 99.14 ms. No duplicates, wrong-ride deliveries, connection errors, or disconnects were observed. Both gateways had 10,000 connections; sampled peak gateway RSS was 329.8 and 326.0 MiB, excluding the eight client workers and coordinator. Active setup took 4.00 s on this host, not a user-facing sign-in measurement. Baseline latency is for delivered events only; it does not count missed events as fast.

## Method and scope

- The [loopback-only harness](../../socketServer/bench/tracking-load.mjs) exercises the checked-in `installLiveGpsHandler` and `makeRiderLiveFeed` modules over real Socket.IO WebSocket connections. It starts two separate gateway processes and eight client processes on the same machine.
- The driver sends `driver-location-update`; the corresponding rider receives `ride-driver-position`. Latency is measured from driver emit to the rider callback with a shared host clock, not from a phone sensor to a rendered map.
- Booking lookups and rider snapshots use in-memory fixtures. The test relay forwards already validated positions between gateway processes through local Node IPC, not Redis or a cloud load balancer. In this test, the baseline models independent gateway instances without a cross-instance feed, not a measured production incident.
- A 2.5-second settlement window follows each drive window. Peak scheduler lag was 16 ms without the relay and 75 ms with the relay. Rider clients never made periodic HTTP status requests **by harness design**; this does not verify browser fallback behavior.
- Node 24.22.3, Linux x64, nine CPUs available to Node, ~9.7 GiB host-visible RAM, per-process open-file limit 16,384, Socket.IO 4.8.3 and client 4.8.4. Driver/rider fixtures contain no real data. No traffic to the deployed app, payment service or hosted databases was generated.
- There were 80,000 in-memory driver booking lookups across both modes. The checked-in gateway uses a MongoDB booking lookup on this path, so reaching this cadence can imply about 2,000 lookups/s before other application traffic. Validate the lookup path, pool behavior and DB capacity independently; do not treat this fixture as an Atlas result.
- Not tested: real authentication or booking creation, dispatch, MongoDB/Redis, hosted load balancer/Render/Kubernetes/CDN, TLS or mobile networks, reconnect under load, or sustained production capacity. Separately, 17 tracking security/feed tests passed, including fixture-based stream recovery and snapshot reseeding; that is not a failover test at 10,000 rides.

## Repeat locally

From the repository root on an isolated machine with Node.js, install the locked gateway dependencies and execute the script. Each gateway needs more than 10,000 file descriptors; check `ulimit -n` before the full run. The harness uses only `127.0.0.1`, dynamically selects its own ports, and does not accept a deployment URL.

```sh
npm ci --prefix socketServer
node socketServer/bench/tracking-load.mjs 800   # smaller smoke run
node socketServer/bench/tracking-load.mjs 10000 > tracking-load-results.json
node --test socketServer/test/trackingSecurity.test.mjs socketServer/test/riderLiveFeed.test.mjs
```

Harness SHA-256 for the recorded run: `fd2224969fee7165663e821ca1686f879394dfab0dd3a7bd8c89d36cf251c140`.

## Recommendation

Don't scale the gateway by adding replicas alone. First wire the authorized rider feed into cross-instance delivery, then test two isolated staging replicas with the actual relay and MongoDB, including rolling restart, reconnect snapshots, stale-position handling and recovery without routine HTTP polling. Repeat the ramp at 1k, 5k and 10k rides, then run a longer steady test while recording database reads, delivery loss, p95 latency and resource use. Do not deploy or infer a production ride limit from this run.

<details>
<summary>Raw result JSON</summary>

```json
{
  "rides": 10000,
  "node": "v24.22.3",
  "platform": "linux",
  "arch": "x64",
  "socketIo": "4.8.3",
  "socketIoClient": "4.8.4",
  "availableCpu": 9,
  "totalRamMiB": 9967,
  "setupSeconds": 4,
  "intervalMs": 5000,
  "settleMs": 2500,
  "clientWorkers": 8,
  "runs": [
    {
      "relay": false,
      "rounds": 2,
      "seconds": 10,
      "sent": 20000,
      "sockets": [
        10000,
        10000
      ],
      "same": {
        "n": 10000,
        "p50": 1.83,
        "p95": 4.43,
        "p99": 7.83,
        "max": 42.24
      },
      "cross": {
        "n": 0,
        "p50": null,
        "p95": null,
        "p99": null,
        "max": null
      },
      "all": {
        "n": 10000,
        "p50": 1.83,
        "p95": 4.43,
        "p99": 7.83,
        "max": 42.24
      },
      "duplicate": 0,
      "wrongRide": 0,
      "connectionErrors": 0,
      "disconnects": 0,
      "schedulerLagMaxMs": 16
    },
    {
      "relay": true,
      "rounds": 6,
      "seconds": 30,
      "sent": 60000,
      "sockets": [
        10000,
        10000
      ],
      "same": {
        "n": 30000,
        "p50": 2.11,
        "p95": 5.78,
        "p99": 10.46,
        "max": 56.24
      },
      "cross": {
        "n": 30000,
        "p50": 2.46,
        "p95": 6.24,
        "p99": 11.24,
        "max": 99.14
      },
      "all": {
        "n": 60000,
        "p50": 2.28,
        "p95": 6.04,
        "p99": 11.07,
        "max": 99.14
      },
      "duplicate": 0,
      "wrongRide": 0,
      "connectionErrors": 0,
      "disconnects": 0,
      "schedulerLagMaxMs": 75
    }
  ],
  "gatewayStats": [
    {
      "kind": "stats",
      "peakRss": 345841664,
      "peakClients": 10000,
      "lookup": 40000,
      "snapshots": 5000,
      "out": 30000,
      "in": 30000,
      "sockets": 10000
    },
    {
      "kind": "stats",
      "peakRss": 341823488,
      "peakClients": 10000,
      "lookup": 40000,
      "snapshots": 5000,
      "out": 30000,
      "in": 30000,
      "sockets": 10000
    }
  ]
}
```

</details>
