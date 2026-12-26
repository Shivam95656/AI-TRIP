# Configuration reference

Copy `.env.example` into the repository root. Vite reads that directory; the API accepts root execution or `apps/api` workspace execution. Restart the API after changes and rebuild the browser for `VITE_*` changes. Production rejects demo mode, missing required service keys and a non-HTTPS web origin.

| Variable                                                        | Scope / behavior                                                                                                         |
| --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `NODE_ENV`                                                      | development, test or production                                                                                          |
| `PORT`                                                          | API listener, default 4000                                                                                               |
| `WEB_ORIGIN`                                                    | Exact frontend origin; production HTTPS; also used in email links                                                        |
| `DEMO_MODE`                                                     | true only for local demonstrations; false for Supabase                                                                   |
| `DEMO_COOKIE_SECRET`                                            | 32+ characters; replace local default; never reuse for deployed auth                                                     |
| `DEMO_STORAGE_PATH`                                             | Local JSON path relative to API process working directory                                                                |
| `SUPABASE_URL`, `SUPABASE_ANON_KEY`                             | Server public project coordinates; production required                                                                   |
| `SUPABASE_SERVICE_ROLE_KEY`                                     | Server/worker only; privileged outbox, auth management and worker RPCs                                                   |
| `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`                   | Browser public project credentials; RLS is the boundary                                                                  |
| `VITE_API_URL`                                                  | API origin when separate, e.g. `https://api.example.com`; blank for same-origin `/api/v1`                                |
| `GEMINI_API_KEY`                                                | Server and worker generation/embedding key                                                                               |
| `GEMINI_MODEL`                                                  | Configurable generation model; default `gemini-3.5-flash-lite`; validate availability and output quality in your account |
| `EMBEDDING_MODEL`                                               | `gemini-embedding-001`; changing model requires reindexing                                                               |
| `EMBEDDING_DIMENSIONS`                                          | Exactly 768 for current SQL; dimensional changes need a new migration and full reindex                                   |
| `GEMINI_INPUT_USD_PER_MILLION`, `GEMINI_OUTPUT_USD_PER_MILLION` | Optional price estimates; zero means not configured, not free                                                            |
| `REDIS_URL`                                                     | Persistent BullMQ-compatible Redis; use TLS externally and noeviction                                                    |
| `WEATHER_ENABLED`                                               | Enables supported Open-Meteo forecast requests; false by default                                                         |
| `GEOAPIFY_API_KEY`                                              | Geocoding and nearby search; unavailable state when absent                                                               |
| `OPENROUTESERVICE_API_KEY`                                      | Driving route estimates and optional comparison; absent means straight-line only                                         |
| `EXCHANGE_ENABLED`                                              | Enables Frankfurter reference rates; never silently converts expense totals                                              |
| `EMAIL_API_KEY`, `EMAIL_FROM`                                   | Resend transactional delivery and verified sender; absent means no email                                                 |
| `ERROR_WEBHOOK_URL`                                             | Optional trusted HTTPS monitoring receiver; only sanitized error metadata is posted                                      |
| `VITE_MAP_TILE_URL`, `VITE_MAP_ATTRIBUTION`                     | Tile URL/attribution; default OSM public tiles for light compliant use; production must review provider terms and CSP    |

The documented Gemini model replaced the deprecated 2.5 Flash default after checking the [official model catalog](https://aistudio.google.com/docs/models). This does not constitute a live model test. Configure API spend limits and evaluate schema adherence before release.

Optional live tests read `.env.live` (gitignored). Set `RUN_LIVE_TESTS=true`, `LIVE_API_URL=https://api.example.com/api/v1`, `LIVE_TEST_EMAIL_A`, `LIVE_TEST_PASSWORD_A`, `LIVE_TEST_EMAIL_B`, `LIVE_TEST_PASSWORD_B` and Supabase public credentials. `LIVE_TEST_AI=true` explicitly enables a billable queued-generation test. Use disposable staging accounts only.
