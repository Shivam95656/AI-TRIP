# Security architecture and review boundaries

## Trust boundaries

Untrusted browser input and AI output pass through Zod validation. Supabase verifies production bearer tokens using Auth, and the application looks up roles server-side. The browser's public anon key is not a secret; RLS protects data. Service-role credentials are restricted to the API/worker and never placed in frontend env variables. Supabase session persistence uses its browser SDK/PKCE; therefore XSS defense is especially important.

Authenticated routes load a trip through the repository before accessing dependent resources. PostgreSQL policies separately enforce owner/editor/viewer access. Security-definer RPCs have restricted search paths and explicit permission/revision checks. Parent-child checks prevent linking an activity or receipt to another trip. SQL tests execute direct attacks against the policy layer, not only HTTP routes. [Supabase RLS guidance](https://supabase.com/docs/guides/database/postgres/row-level-security).

## Applied controls

| Risk                       | Control and boundary                                                                                                                                        |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Broken access control      | RLS on all 32 application tables, trip permission helpers, role lookup, per-trip private presence policies                                                  |
| Lost update                | Revision compare under row lock; immutable owner; atomic itinerary snapshot                                                                                 |
| Session forgery            | Supabase Auth in production; signed HttpOnly SameSite=Strict cookie only in demo                                                                            |
| CSRF / cross-origin writes | Strict production origin, mutation origin checks; bearer token required outside demo                                                                        |
| XSS                        | React text rendering, no model HTML, safe map popup DOM; deployment CSP must allow only actual providers                                                    |
| Injection / SSRF           | Parameterized Supabase/RPC requests; fixed HTTPS provider allowlist and redirects rejected; ingestion accepts text rather than fetching arbitrary URLs      |
| Abuse                      | Bounded request/body/file sizes, API/AI rate limits, limited generation attempts and tool calls                                                             |
| File disclosure            | Private buckets, scoped metadata, MIME + magic bytes, random object paths, short signed downloads, forced download behavior                                 |
| Public link leakage        | High-entropy tokens stored as hashes, seven-day expiry and revocation; exported public itinerary omits activity notes and never contains documents/expenses |
| Invitation misuse          | Hashed token, recipient-email check, expiry, one-time acceptance and owner-scoped creation                                                                  |
| Prompt injection           | Explicit untrusted references, no arbitrary-fetch/write/purchase tools, schema and URL/provenance validation, human approval                                |
| Secret leakage             | Gitignored env files, redacted logs, sanitized monitoring payloads, no response stack traces                                                                |
| Administrative misuse      | Server role gate, separate-account privilege changes, audit records and restricted service operations                                                       |

A public link exposes the itinerary to anyone holding the link until revoked or expired. Do not place sensitive information in public titles or activity descriptions. Already downloaded exports cannot be revoked.

## Files and offline behavior

Uploads accept PDF/JPEG/PNG only, up to 10 MB (avatars 2 MB). Signature checks do not detect all malicious documents. Malware scanning, quarantine and content-disarm are not implemented; choose an approved scanning service before exposing uploads at scale. Private documents are not put into Cache Storage or the service worker. The PWA caches only a generic offline page and icon, not trip records, access tokens, map tiles or tickets. Browser downloads are under user control.

Storage policies were executed in PGlite using minimal Storage schemas. This caught and corrected an ambiguous SQL `name` reference that prevented legitimate downloads. Hosted signed URL behavior still requires a live test. [Storage access-control guidance](https://supabase.com/docs/guides/storage/security/access-control).

## Operational requirements still open

Configure host TLS/CSP, trusted proxy topology, secret rotation, backup restore drills, anomaly alerts, provider spend caps and an incident owner. The rate-limit store is process-local; use a shared limiter before horizontally scaling API replicas. Provider health/cache are process-local. Email delivery is at-least-once with provider idempotency, not mathematically exactly-once. Protect Redis and logs as sensitive infrastructure. Run dependency scanning continuously; a clean npm audit is not a penetration test.

Account deletion removes owned trips, private files and the Auth account through configured services; partial storage/provider failure requires operator reconciliation. Add an operational erasure audit and legally reviewed retention policy before collecting real travel documents. Privacy/terms pages are clearly marked prelaunch drafts and must be reviewed for the deployment jurisdiction and provider data-use terms.

Do not claim OWASP certification, GDPR compliance, encryption certification, prompt-injection immunity or production readiness based on this implementation alone.
