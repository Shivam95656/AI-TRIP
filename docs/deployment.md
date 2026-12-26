# Deployment, operations and recovery

These are reviewable deployment artifacts. No deployment has been run. Docker was unavailable in the development environment; CI includes image builds for verification elsewhere.

## Deployment topology

```mermaid
flowchart LR
 Browser --> CDN[Static frontend: Vercel or Render]
 Browser --> API[Express API]
 Browser --> Auth[Supabase Auth and private Realtime]
 API --> DB[(Supabase PostgreSQL + pgvector)]
 API --> Storage[Private Supabase Storage]
 API --> Redis[(Persistent Redis)]
 Redis --> Worker[BullMQ generation and notification worker]
 Worker --> DB
 Worker --> Gemini[Gemini and embeddings]
 Worker --> Email[Transactional email]
 API --> Providers[Weather / places / routing / reference FX]
```

## Staging first

1. Make `tripai` the repository root so workflows and build paths resolve. Use Node 22, a separate Supabase staging project and separate provider keys.
2. Review and apply SQL migrations, then seed the reference catalog. Supabase CLI: `supabase link --project-ref STAGING_REF`; inspect project, then `supabase db push`. Seed via reviewed SQL editor/import. Local `supabase start` / `supabase db reset` requires Docker and resets only the explicitly selected local database.
3. Configure email confirmation, SMTP and Google OAuth in Supabase. Add exact callback `/auth/callback` and reset `/auth/reset` routes for each approved frontend origin. Do not use broad production redirect wildcards.
4. Set server variables from the configuration reference, `NODE_ENV=production`, `DEMO_MODE=false`, HTTPS `WEB_ORIGIN` and provider budgets. Index knowledge with the staging embedding credentials.
5. Build: `npm ci && npm run build`. API: `node apps/api/dist/server.js`. Worker: `node apps/api/dist/worker.js`. Serve `apps/web/dist` with SPA fallback and HTTPS. Do not use Vite's development server in production.
6. Start Redis first, then API and worker, then web. Poll `/api/v1/ready` and `/api/v1/health`. The first checks DB and Redis; the second checks API liveness. Neither proves a provider is healthy.
7. Run opt-in live checks, two-user collaboration/document tests, email delivery checks and recovery drills. Then request approval for the specific production release.

## Render

### Free prototype deployment

`infrastructure/render-free.yaml` defines one explicitly free web service. It builds the web and API workspaces and runs `scripts/start-free.mjs`, which supervises the API and queue worker together. The API serves the built frontend with SPA routing and a Content Security Policy that allows the configured Supabase host and default map tiles. `RENDER_EXTERNAL_URL` supplies the HTTPS application origin; keep `VITE_API_URL` empty for same-origin API calls. Only application credentials belong on this host; never upload Render or Supabase administration tokens.

This is prototype hosting, not an always-on production deployment. Render sleeps the entire instance after inactivity; generation and reminders pause until traffic wakes it. All free web services in the workspace share its monthly allowance. Redis without persistence can also lose jobs. The supervisor stops both processes if either exits unexpectedly so the host can restart a consistent service. No paid background worker is provisioned. Gemini usage remains subject to the user's provider quota and pricing.

Add the deployed origin and exact `/auth/callback` and `/auth/reset` URLs to Supabase Auth's allowed redirects. Existing local URLs can remain available for development. Automatic deployment is disabled, so later releases require an explicit deployment.

`infrastructure/render.yaml` defines API, worker and static site; provision environment groups `tripai-server` and `tripai-browser` before applying. Use a compatible persistent Redis service and Supabase, not a second relational database. The browser group contains only public Vite variables. `VITE_API_URL` is the API origin, not `/api/v1`. Set `WEB_ORIGIN` to the static frontend origin. Disable automatic deploys until release approval.

The blueprint is a template and has not been submitted to Render validation. Review service plans, region, outbound network restrictions and current [Blueprint schema](https://render.com/docs/blueprint-spec) in your account. SSE needs streaming responses and a request timeout greater than the configured provider timeout.

## Vercel frontend alternative

Import this repository using the root `vercel.json`. Build command and output directory point at the web workspace. Configure only public Vite variables; keep API/worker on Render or another long-running host. Configure Auth redirects and CORS for the final frontend hostname. Preview deploys need distinct authorized origins/projects; they are not automatically trusted. Set a Content-Security-Policy matching the exact API, Supabase and tile hosts before launch.

## Docker Compose

`docker compose --env-file .env config` reviews resolved configuration (do not paste it publicly: it contains secrets). `docker compose up --build -d` starts production API/worker, Redis and an unprivileged nginx frontend on loopback port 8080. A TLS reverse proxy on the host should terminate the configured HTTPS origin and forward to 127.0.0.1:8080. The browser then uses same-origin API requests. Compose expects already-provisioned Supabase; it does not purchase or deploy a database. The worker image disables the API HTTP health check because it does not expose HTTP.

Protect the internal Docker network. Redis is not published to the host; volume persistence and `noeviction` are configured. For managed Redis, use TLS and provider authentication. The first Docker version retains build dependencies in the API image; minimizing and pinning image digests is an optimization to complete before a hardened release.

## CI and manual CD

CI installs from the lockfile, lints, type checks, executes unit/API/SQL/browser tests, builds, audits and builds containers. CI contains no provider credentials. The deploy workflow is `workflow_dispatch` only and triggers configured Render hooks after checks. Set GitHub `staging` and `production` environments, required reviewers and environment secrets. A hook acknowledgment is not a healthy deployment: operators must check the provider rollout and smoke-test it. Database migrations remain an explicit reviewed release step; the workflow never silently changes the database.

## Observability

Pino records request IDs and sanitized failure types; avoid adding request bodies or credential headers to logs. `ERROR_WEBHOOK_URL` posts error metadata to a configured receiver. Admin provider health is per-process observed request health, not an uptime SLA or fleet aggregator. Usage costs are estimates from configured token rates, not billing invoices. Track worker failures, queue age, generation duration, API 5xx/429, DB/storage utilization, email failures and spend externally. Configure alerts before launch.

## Backups and restoration

Define recovery-point and recovery-time targets with the operator; none have been measured here. Enable the selected Supabase plan's backup/PITR facilities. Keep encrypted, access-restricted logical DB exports and separately back up Storage object bytes: a database backup alone does not restore uploaded files. Maintain a manifest of object path, size and checksum in the backup system. Protect Redis append-only backups and queue data as sensitive, including invitation tokens. Retain secrets in the hosting secret manager, not backup source trees.

Restore to a separate project first. Restore schema/data/roles in the documented Supabase order, restore private Storage buckets and objects, set new provider credentials, and verify policies with two accounts. Run live checks, compare object counts and manually verify a private download. Reindex only if model/dimensions changed. Replay outstanding queued jobs using their IDs; do not double-apply saved itineraries. Measure and record the drill before claiming recoverability.

## Rollback

Record release Git SHA, image digest, migration version and config version. Roll API/web/worker back together to compatible artifacts. Prefer forward corrective SQL migrations; do not blindly drop columns to reverse a release. Pause AI via feature flags while resolving worker issues. If data must be restored, freeze writes, take a forensic backup, restore to a separate verified project, reconcile post-backup user changes and only then switch traffic after approval. Revoke leaked keys and share/invitation tokens if relevant.
