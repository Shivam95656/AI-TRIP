# Launch checklist — not yet launch-ready

## Local implementation gate

- [x] Actual typed frontend/backend/shared source, migrations and seed created.
- [x] Deterministic money, route and AI validation logic implemented.
- [x] Cross-user API and PostgreSQL isolation tested.
- [x] Private storage/presence policies executed in SQL tests.
- [x] Demo mode labelled and forbidden in production.
- [x] Local unit/API tests and SQL checks pass at the recorded revision.
- [x] Final stable-source lint, typecheck, browser suite, build and runtime smoke recorded.
- [x] Deployment/recovery/security/API/manual/capstone documentation created.

## Staging verification — requires actual services

- [ ] Supabase migrations/seed applied in a dedicated staging project; real vectors indexed.
- [ ] Email signup/verification/reset/session refresh/Google callback tested.
- [ ] Owner/editor/viewer/outsider tested in independent browsers and direct API calls.
- [ ] Live comments, votes, presence and stale edits verified; revocation removes access.
- [ ] Real Gemini schemas, streaming, tools, refusal/error cases and retrieval relevance evaluated.
- [ ] Persistent Redis tested across worker/API restarts, queue outage, cancellation and retries.
- [ ] Private Storage upload/signed URL expiry/deletion and account erasure tested.
- [ ] Revocable public shares exclude every private field and file.
- [ ] Weather/geocode/nearby/driving/FX adapters validated with correct keys, dates and licenses.
- [ ] Departure/activity/itinerary/budget/collaboration and invitation email checked with opt-in/out, retries and duplicate prevention.
- [ ] Administrator controls tested with two real staff accounts; no self escalation or demo admin.
- [ ] Docker images build and Compose starts in a Docker-capable environment.
- [ ] Mobile/desktop keyboard, screen-reader and contrast audit completed; current tests are not certification.
- [ ] Load/soak and abuse tests establish acceptable limits; scale bottlenecks addressed.

## Security, operational and legal gate

- [ ] Final HTTPS/CSP/CORS/Auth redirects configured for exact production hosts.
- [ ] Secrets rotated, stored server-side and excluded from all browser bundles/logs.
- [ ] Dependency/container scans and an independent security review completed.
- [ ] Upload malware/quarantine approach approved or sensitive uploads explicitly scoped.
- [ ] Error monitoring, queue-age/failure alerts, spend caps and incident ownership configured.
- [ ] Database AND Storage backups exist; restore drill records recovery time and data loss window.
- [ ] Privacy/terms/contact/operator identity, retention and erasure procedures legally reviewed.
- [ ] Model/provider data-use terms, map tiles and image rights reviewed for intended use.
- [ ] Model price rates updated; cost dashboard understood as estimates, not invoices.
- [ ] Known product gaps in IMPLEMENTATION_STATUS are resolved or explicitly accepted in launch scope.
- [ ] Staging acceptance evidence reviewed; rollback artifacts and release SHA recorded.
- [ ] Explicit owner approval received for this particular public deployment and any service purchases.

No checkbox for a hosted/operational gate has been marked merely because configuration or code exists. No public deployment or purchase has been performed.
