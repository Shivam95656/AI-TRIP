# TripAI — Intelligent Travel Companion

A full-stack travel workspace with a responsive React interface, versioned itineraries, deterministic expense accounting, source-attributed Gemini planning, private documents and Supabase collaboration.

**Live app:** [Open TripAI Discover](https://tripai-free.onrender.com/discover)

**Delivery status:** a hosted demo is available, but the application is **not certified launch-ready**: hosted integrations, container execution, operational recovery and legal review still need verification. See [implementation status](IMPLEMENTATION_STATUS.md) and [launch checklist](LAUNCH_CHECKLIST.md). No services have been purchased.

![TripAI desktop landing page](docs/screenshots/landing-desktop.png)

## Run locally

Use Node.js 22.13+ (22.24 recommended), npm and Git. From this `tripai` directory:

```powershell
npm ci
Copy-Item .env.example .env
npm run dev
```

On macOS/Linux replace `Copy-Item` with `cp`. Open **http://localhost:5173**. API: **http://localhost:4000/api/v1/health**. Swagger: **http://localhost:4000/api/v1/docs**. Stop with Ctrl+C.

Demo mode needs no cloud account. A signed HttpOnly cookie identifies an isolated local user; JSON records persist under `apps/api/.data/` when launched by the workspace script. Documents stay in that local data directory. Generated plans and assistant replies are explicitly marked demonstration content. Google/email login, shared voting/presence, email delivery and administrator access require real services. Demo mode cannot start with `NODE_ENV=production`.

## What is included

- A travel photography landing page, discovery/filtering/comparison, wishlist, dark mode, dashboard, responsive navigation and installable privacy-conscious PWA.
- Four-step planner, saved/resumable drafts, progress/cancellation, durable production generation, validated structured Gemini responses and real pgvector retrieval.
- Drag/keyboard itinerary editing, autosave, revision conflicts, undo/redo, versions, fixed activities, schedule checks, map search and constrained nearest-neighbour/2-opt optimization.
- Expense CRUD, receipts, exact minor-unit arithmetic, category charts, deterministic group splits and settlements; currencies remain separate rather than silently applying stale FX.
- Streaming trip assistant, bounded read-only function calls and explicit proposed-change confirmation.
- Authenticated Supabase collaboration, email-bound invitations, comments, activity voting, private presence and RLS-protected records.
- Private file upload/download/deletion, PDF/CSV/ICS exports and revocable expiring public itinerary links that exclude private notes and documents.
- Preference-aware reminders, configurable email queues, administrator operations, audit records, provider health, usage/cost estimates and feature switches.

Provider-dependent features and remaining product gaps are listed individually in [IMPLEMENTATION_STATUS.md](IMPLEMENTATION_STATUS.md).

## Repository

```text
apps/web/                 React routes, editor, maps, charts, PWA
apps/api/                 Express middleware/routes, services, domain, repositories
packages/shared/          Typed contracts and original destination reference data
packages/validation/      Shared Zod input and AI output schemas
packages/ui/              Accessible Radix-based UI primitives
supabase/migrations/      Normalized schema, RLS, RPCs, Storage and Realtime policies
supabase/seed.sql          Eight destinations, attractions, original CC0 knowledge
scripts/                  Builds, real embedding indexing, database/live checks
infrastructure/           Dockerfiles, nginx and Render configuration
.github/workflows/        CI plus manual environment-gated deployment
 tests/                   Vitest, Supertest and Playwright coverage
 docs/                    Architecture, diagrams, runbooks, manuals and evidence
```

## Real service setup

1. Create an isolated Supabase project and Redis instance yourself after reviewing costs. Install the Supabase CLI using its official distribution.
2. Apply all migrations in filename order with `supabase link --project-ref YOUR_REF` then `supabase db push`. Review the target first. Apply `supabase/seed.sql` in the SQL editor for reference content; seed data does not include fake embeddings or fake users.
3. Set server `DEMO_MODE=false`, Supabase URL/anon/service-role keys, Gemini key/model and Redis URL. Set browser `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`. Never expose the service-role key or provider secrets in `VITE_*` variables.
4. Configure Auth site/redirect URLs and Google OAuth, verified SMTP and private buckets. Run `npm run db:index` to create actual 768-dimensional vectors. This calls the embedding provider and can incur charges.
5. Run `npm run dev` and, in a second terminal, `npm run worker`. Production starts use the compiled files shown in [deployment](docs/deployment.md).
6. Use two dedicated test accounts and run the opt-in [live checks](docs/testing.md). Complete the full launch checklist before inviting public users.

See [configuration](docs/configuration.md) for every variable and [database](docs/database.md) for initial administrator setup.

## Verification

```sh
npm run lint
npm run typecheck
npm test
npm run db:test
npx playwright install chromium
npm run test:e2e
npm run build
npm audit --audit-level=high
npm run test:live
```

Latest local result: **44 unit/API + 29 SQL + 10 browser tests passed**, lint/typecheck/build/compiled startup passed, npm audit reported zero vulnerabilities.

The live command skips unless explicitly enabled. Unit/API tests use deterministic demo providers; PGlite executes real PostgreSQL/pgvector SQL with minimal hosted-service schema substitutes. Neither is proof of hosted OAuth, Realtime delivery or paid provider behavior. See [test evidence](docs/testing.md).

## Documentation

[Capstone report and diagrams](docs/capstone.md) · [Database / ER](docs/database.md) · [API](docs/api.md) · [Security](docs/security.md) · [User/admin manual](docs/manual.md) · [Deployment and recovery](docs/deployment.md) · [Operating costs](docs/costs.md) · [Asset credits](docs/ASSETS.md)
