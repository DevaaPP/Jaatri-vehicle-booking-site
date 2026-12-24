# Continuous deployment: Jaatri

## Ownership and flow

The canonical **production** web project is Vercel `devaapps-projects/ride-now-vehicle-booking-site` connected to `DevaaPP/Jaatri-vehicle-booking-site`, production branch `main`, serving `https://www.jaatri.in`. The Niyar18 source repository is kept in sync, but is not a second production deployment controller. Independent staging deployments can retain their own database, credentials and domains; never point staging at production data.

1. A feature branch and PR get an isolated preview. GitHub Actions installs locked dependencies, uses Node 24 for web (matches the current Vercel production project) and Node 22 compatibility for gateway tests, checks types, runs the release-checker tests, the behavioral suite with a disposable MongoDB replica set, the Next.js build and socket tests.
2. Human review/approval precedes the merge. The automation does not merge PRs. If configuring GitHub rulesets, use PR + required check `Build & Verify Production App` on production main; do not require a self-review that the actual owner cannot satisfy or accidentally prohibit the authorized upstream fast-forward sync.
3. The Git integration creates a production deployment from the resulting main commit. **The required Vercel Deployment Check configured below must pass before the deployment receives production domains.** A failure leaves the previous healthy deployment serving. No second deploy hook runs against the production Vercel project.
4. After the build-and-verify job passes, `Verify Live Production Release` checks only the public production readiness endpoint. It requires HTTP 200, status `ok`, database `connected`, environment `production` and exact full Git SHA from the push. A healthy *previous* release is not success. It times out rather than accepting a stale revision. A new push supersedes the older workflow. The verifier is read-only: no ride, login, OTP, payment, DB write or automatic rollback.
5. Verify and fast-forward the upstream repository only when its prior head is an ancestor of the reviewed release. Retain the prior good production deployment for rollback.

## One-time Vercel setup — REQUIRED for the promotion gate

The repository cannot by itself configure a project's Deployment Checks. Do these once in the authenticated Vercel project dashboard:

- Open [project settings](https://vercel.com/devaapps-projects/ride-now-vehicle-booking-site/settings). In Git settings confirm the connected repo is `DevaaPP/Jaatri-vehicle-booking-site` and production branch is `main`. Ensure production auto-assignment of custom domains remains enabled.
- Open **Deployment Checks** → **Add Checks** → **GitHub**. Select the job named `Build & Verify Production App` from the existing GitHub Actions workflow. Make it required/block production domain promotion; choose production only. Keep this job name stable.
- **Do not select `Verify Live Production Release` as a required deployment check.** It intentionally waits for the actual public production domain and a promotion gate on it would deadlock. Likewise do not require legacy hook jobs for the Vercel gate.
- Ensure System Environment Variables are exposed. The readiness endpoint reads only Vercel's `VERCEL_GIT_COMMIT_SHA` and `VERCEL_ENV` for release identity, not user credentials.
- On the next approved merge, check that Vercel holds domain assignment until the required GitHub Actions job finishes and that the post-promotion verifier accepts the exact commit. A green preview alone does not establish that the production gate is enabled.

No new Vercel token or deploy-hook secret is required. Keep the current production project, URL and environment variables. Do not disable auto-assignment or disconnect Git unless doing a separately approved migration.

## Realtime gateway CD

For the existing Git-linked Render gateway, use the Render service settings **Auto-Deploy → After CI Checks Pass** and verify the intended repository/branch. Both Render Blueprint files specify this and locked installs via `npm ci`; the gateway uses its existing `/health` liveness path; the optional Render web service retains its current health-check configuration. The root and app Vercel configs also use `npm ci`. Existing manually configured services may not inherit the Blueprint; verify their settings individually. It does not change instance count or enable opt-in tracking.

Use *one* deployment mechanism for each service. When Render native Git CD is confirmed, set the GitHub repository variable `RENDER_NATIVE_CD=true` to skip the optional legacy Render hook. If a legacy hook is still the only deployment mechanism, leave it configured until native CD is verified; it fires only after the CI gate passes. A hook acceptance is not proof the gateway is healthy. The production web verifier does not wait for Render to avoid circular CI dependencies. Do not publish hook URLs or API tokens.

## Failure handling

- **Failed CI**: do not merge unreviewed code; a required Vercel gate prevents promotion even if a production build finished.
- **Failed promotion or verifier**: inspect Vercel deployment, its required checks and runtime logs. Old SHA, missing commit metadata, readiness 503, timeout or incorrect domain are actionable failures, not successful deployment.
- **Rollback**: choose a previously verified production deployment in Vercel and only roll back with authorization; check whether automatic domain assignment needs restoring afterward. Do not automatically roll back an arbitrary deployment or execute data migrations.
- **Render readiness**: verify health and release logs separately; the liveness route is not proof of end-to-end GPS/dispatch reliability. No production synthetic rides or payment actions.

Provider references: [Vercel Deployment Checks](https://vercel.com/docs/deployment-checks), [Vercel Git integration](https://vercel.com/docs/git), [System environment variables](https://vercel.com/docs/environment-variables/system-environment-variables), [Render auto-deploy modes](https://render.com/docs/deploys), [Render Blueprint settings](https://render.com/docs/blueprint-spec).
