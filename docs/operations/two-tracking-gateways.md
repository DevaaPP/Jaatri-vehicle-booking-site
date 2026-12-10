# Two tracking gateways: rollout and rollback

## Topology

- **Existing primary gateway (one instance):** root namespace, dispatch, driver
  presence, calls, shared tracking, OTP and internal event writes. It continues
  to support the current rider and driver clients.
- **One dedicated, load-balanced tracking service (two instances):**
  `/driver-gps` accepts signed driver connections and checks the current
  assignment in MongoDB; `/rider-live` accepts signed rider connections.
  Both use WebSocket only, so there is no long-polling session affinity
  requirement. A rider and driver can be on different replicas. Dispatch,
  legacy rooms, OTP, and internal event endpoints are absent or rejected here.
- **Shared staging Redis and MongoDB replica set:** Redis forwards authorized
  positions between the tracker replicas. The primary bridges dedicated ingress
  events only to interested, authorized legacy booking-room participants. Redis
  is not the source of booking ownership or completion. Hot GPS authorization
  lookups are coalesced into indexed, bounded MongoDB batches without caching
  authority between batches. This reduces query round trips, not the number of
  booking records whose current assignment must be checked.

## Isolated hosted staging

1. Set up a separate, test-data-only MongoDB replica set, a Redis instance with
   TCP/TLS connectivity, a new shared staging socket signing secret, and a
   staging web build. Do not copy production ride or payment data.
2. Start a **single primary** on the tested revision. Set
   `RIDER_POSITION_RELAY_ENABLED=true`, `RIDER_GPS_BATCH_ENABLED=true`,
   `RIDER_POSITION_REDIS_URL` and `RIDER_POSITION_REDIS_PREFIX`. Keep the
   primary as the target for `NEXT_PUBLIC_SOCKET_SERVER` and the existing
   internal-emission/OTP settings.
3. Start a **separate tracking service** on the same revision. On Render, set
   root directory `socketServer`, build command `npm ci`, start command
   `npm start`, and manually scale to two instances on a suitable plan.
   Render's free instance type does not support scaling a service to two
   instances. Do not alter the existing one-instance gateway or attach its
   WhatsApp session disk to the tracker service.
4. Set `SOCKET_GATEWAY_MODE=rider-tracking` and
   `RIDER_POSITION_RELAY_ENABLED=true` on both tracking instances. They need the
   same staging Redis URL/prefix, same staging replica-set URI, same staging
   signing secret, and `NEXT_BASE_URL` allowing the exact staging web origin.
   Use a separate secret, database and Redis/prefix in each environment.
5. Probe each tracker at `/readyz` before routing traffic to it. This checks
   Mongo connectivity, active booking change stream and Redis subscription.
   The `/health` probe is liveness and exposes only aggregate state. If the
   provider combines readiness/routing with automatic restarts, use
   `/health` for that restart policy and monitor `/readyz` separately; an
   unready tracker rejects new sessions. The primary's readiness does not
   depend on Redis so unrelated features remain reachable during a relay outage.
6. Set `NEXT_PUBLIC_RIDER_TRACKING_SOCKET_URL` to the **one** HTTPS origin of
   the load-balanced tracker service, and enable
   `NEXT_PUBLIC_RIDER_LIVE_PUSH_ENABLED=true` in the **staging** web build.
   Rebuild. Token issuance stays with the app; the partner's existing
   primary connection still handles non-GPS functions.
7. Verify tracker traffic reaches both instances, and live GPS crosses nodes
   and recovers when one is restarted. Test reconnect after a Redis restart,
   stale-marker behavior, and primary fallback. Confirm OTP, dispatch,
   chat/calls, and driver presence through the primary before and during those
   restarts. On an isolated hosted load test, ramp to 1k, 5k, then 10k concurrent
   rides; measure distinct connections, GPS delivery and lag, booking batch
   reads/errors/rejections, Redis traffic, and Mongo query latency. Run a
   sustained soak sized for the release's peak, not just a short burst. Capture
   the actual stage plan/limits, measurements and owner approval before moving
   the production flag.

## Rollback

Remove `NEXT_PUBLIC_RIDER_TRACKING_SOCKET_URL` and rebuild the web app to put
new clients back on the previous socket origin; use the last known-good build
for a rapid rollback. Keep the primary socket URL and OTP/dispatch settings
unchanged. Drain tracker traffic before stopping the two instances or removing
Redis settings. If the dedicated driver connection goes away or reports the
broker is unavailable, the client can submit a fresh GPS fix on its existing
primary connection; riders mark old GPS as stale rather than displaying it as
fresh. This is not a guarantee of fresh cross-instance delivery without Redis.

Provider references: [Render scaling](https://render.com/docs/scaling),
[WebSocket routing](https://render.com/docs/websocket),
[health checks](https://render.com/docs/health-checks).
