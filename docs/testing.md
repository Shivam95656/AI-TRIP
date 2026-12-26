# Verification record

Local verification on Windows PowerShell, Node 22.24.0 used by npm scripts. Host npm runs under Node 20.18 and reports an engine warning during install; supported setup is Node 22.13+ (22.24 recommended). No warning is treated as a substitute for passing checks.

## Automated layers

| Layer            | Command                        | Coverage                                                                                                                                                                                                                                                                                                |
| ---------------- | ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Lint             | `npm run lint`                 | ESLint TypeScript/source/scripts                                                                                                                                                                                                                                                                        |
| Type checking    | `npm run typecheck`            | Web and API TS projects                                                                                                                                                                                                                                                                                 |
| Unit and HTTP    | `npm test`                     | 44 Vitest/Supertest tests: money/splits/settlements, route constraints, recommendations, AI schema/provenance, RAG chunks, file signatures, export escaping/PDF, authentication isolation, trip lifecycle, expenses, proposals, sharing, settings, admin boundary, SSE fragments and timezone reminders |
| SQL policies     | `npm run db:test`              | 29 PostgreSQL/pgvector checks: all migrations and seed, 32 RLS tables, role isolation, revision conflicts, invitation recipient/replay, split conservation, vote preservation, atomic date edits, Storage policy isolation, presence and worker privilege/cancellation/revocation                       |
| Browser          | `npm run test:e2e`             | Five journeys each on desktop Chromium and Pixel 7-sized Chromium                                                                                                                                                                                                                                       |
| Production build | `npm run build`                | Vite production web plus bundled API/worker                                                                                                                                                                                                                                                             |
| Compiled smoke   | `npm run test:build`           | Runs compiled API in a temporary demo store and requests health/OpenAPI                                                                                                                                                                                                                                 |
| Dependency audit | `npm audit --audit-level=high` | npm advisory database; not a full security review                                                                                                                                                                                                                                                       |
| Optional live    | `npm run test:live`            | Explicit opt-in only; no live credentials were supplied                                                                                                                                                                                                                                                 |

The browser journeys cover landing/search/theme/layout, wizard generation and persisted edits/undo, actual expenses and explicit assistant confirmation, private document isolation/public-link revocation/PDF download, and dashboard/wishlist/settings/admin denial/draft resume. Traces are retained on failure and HTML results appear in `playwright-report` (gitignored).

## Current results

Recorded on 26 December 2026:

- ESLint: pass, no errors.
- TypeScript web/API projects: pass.
- Vitest/Supertest: **44 passed** across three files.
- PostgreSQL/pgvector: **29 passed**, every migration and seed executed.
- Playwright: **10 passed** across desktop/mobile Chromium. The earlier restart-interrupted browser run was superseded by a full stable-source pass.
- Production web, API and worker builds: pass. Rollup reports two harmless third-party Zod comment-annotation warnings; these are not application type errors.
- Compiled API health/OpenAPI startup smoke: pass.
- npm audit: **0 reported vulnerabilities** at verification time.
- Opt-in live tests: **SKIPPED**, because `RUN_LIVE_TESTS` and real credentials were not supplied.
- Docker/Compose/hosted OAuth, Realtime, Gemini, email and commercial provider verification: **NOT RUN** locally.
- Refreshed landing, dashboard and itinerary screenshots at desktop/mobile widths: no browser exceptions or horizontal overflow. Screenshots live in `docs/screenshots`; external tiles are network-dependent and have a visible failure state.

## Important defects found and corrected

- Undo could return to the already-saved state while leaving an unsaved status label. Autosave now explicitly marks equality as saved.
- A fresh demo page could start concurrent requests before the session cookie existed. Bootstrap now establishes the demo session first.
- Replacing normalized itinerary rows removed activity votes. The atomic save preserves votes only for activity IDs that survive in the same trip.
- Simultaneous plan/date and itinerary updates validated against old dates. SQL now validates the updated dates within the transaction.
- A Storage policy compared `d.path` against an ambiguous `name`, which resolved to document display name rather than object name. Explicit outer qualification fixes legitimate access and is covered by owner/viewer/outsider tests.
- The compiled API initially retained source-workspace imports. The build now aliases shared packages into the bundle; runtime smoke verifies the artifact.
- Stream parsing handles fragmented UTF-8, escaped JSON text and CRLF event boundaries; a final structured result is still required.

## Test boundaries

Demo tests verify behavior and authorization logic without claiming real AI quality. PGlite runs PostgreSQL and pgvector, but Auth/Storage/Realtime service schemas are minimal test substitutes. SQL policy success cannot prove real OAuth redirects, token lifecycle, signed URL service behavior or websocket delivery. Browser tests use Chromium, not Safari/Firefox or a full assistive-technology audit. No load, penetration, recovery or container runtime acceptance test has been completed locally.

## Opt-in staging tests

Create two disposable verified non-admin accounts and copy the live variables listed in configuration.md into `.env.live`. `RUN_LIVE_TESTS=true` enables the script; otherwise it prints SKIP and exits without remote requests. The script signs into both accounts, verifies DB/Redis readiness, creates a disposable trip, checks API and direct-Supabase cross-user denial, checks admin denial, and cleans up its trip. It never creates or deletes user accounts. `LIVE_TEST_AI=true` additionally requests one real generated trip through the worker, which can incur provider charges.

Supplement it with manual two-browser acceptance: invite the second account, verify viewer denial then editor save, race revisions, comment/vote/presence, revoke access and verify subsequent denial. Upload a test-only PDF, confirm signed download expiry and revocation behavior, account deletion and orphan reconciliation. Test Google/email/reset flows, provider failures and configured email opt-out/retry cases. Record provider request IDs without retaining secrets or personal document content.

CI runs deterministic tests, audits and Docker builds. Manual CD requires configured GitHub environments and secrets; a green local build does not authorize public deployment.
