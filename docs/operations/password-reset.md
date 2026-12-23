# Password reset operations

The full-page sign-in form links to password recovery from both the initial
screen and email login. The user submits a verified email address, receives a
six-digit code only if the account uses a verified password, then submits the
code and a new password together. No reset state or code enters a URL, history,
storage, or logs. Existing Google-only accounts retain Google sign-in.

No new environment variables are required: the request endpoint uses the
existing RESEND_API_KEY and RESEND_FROM_EMAIL. The response is intentionally
generic, including for unknown/unverified/Google-only accounts, cooldown and
provider failure. Accepted mail is marked in MongoDB using Next.js after(); a
code is unusable before provider acceptance. No delivery simulation or development
OTP bypass is permitted. Monitor aggregate mail-provider delivery failures in the
existing provider dashboard. A user may wait two minutes before requesting another
code; codes expire after ten minutes and have at most five atomically reserved
attempts. Requests are rate-limited per IP and email in the existing process
limiter; the per-account cooldown and per-challenge attempt cap are durable in
MongoDB across processes. A distributed IP limiter is a separate scaling improvement.

Password replacement and session-version increment are atomic. Web Auth.js
session JWTs minted before a reset (including legacy version-zero JWTs) fail
subsequent session checks. No existing role or email method is elevated or
swapped, and no new identity is created. Web authorization now reads current
sessionVersion and role in MongoDB each time, failing closed if that read fails;
monitor latency and database load after rollout.

**Remaining realtime limitation:** Socket.IO tokens previously issued by the
web application have a 24-hour lifetime at gateway connection time, and existing
connections are not forcibly disconnected on reset. The reset does not revoke
already-issued socket credentials or guarantee an immediate disconnect of those
sessions. Implement gateway session-version validation or revocation propagation
separately before promising real-time revocation. A web request that was already
authorized and in flight at the time of reset is likewise not retroactively
cancelled.
