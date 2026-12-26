# Complete the live setup

The private root `.env` contains the supplied Supabase and Gemini credentials. Keep credentials out of `.env.example`. Demo mode remains enabled until the database and Redis are available.

## Database

`npm run setup:sql` builds `supabase/setup.sql` from the migrations and seed data. For a fresh TripAI database, run that file once in the project's Supabase SQL Editor as the database administrator. It runs in one transaction, creates the application tables, policies, storage buckets and functions, seeds the destination catalog, and initializes profiles for existing authentication accounts. It contains no credentials.

Do not use this fresh-install bundle to update an existing TripAI database; use the unapplied migrations instead. It deliberately fails if application objects already exist. Running the bundle in the SQL Editor does not record Supabase CLI migration history, so reconcile that history before adopting CLI deployments.

To let an agent apply the SQL directly, provide database administration access locally through a `DATABASE_URL` or a `SUPABASE_ACCESS_TOKEN`. The application's publishable and secret API keys do not provide SQL administration access. Do not paste credentials into chat.

## Queue

Set `REDIS_URL` in `.env` to a reachable Redis protocol connection string. Use `rediss://` for a TLS service, including the credentials supplied by that service. An HTTP REST endpoint is not a Redis connection URL. Configure persistent storage and `maxmemory-policy noeviction` for reliable BullMQ jobs.

## Verify and start

Run `npm run setup:check`. It checks Supabase authentication, browser configuration, application table access, Gemini model availability, Redis connectivity and eviction policy without generating AI content. Connection checks do not replace end-to-end testing or production review.

Once the checks pass, set `DEMO_MODE=false`, restart `npm run dev`, and run `npm run worker` in a second terminal. The worker is required for queued itinerary generation. Sign up or sign in through the app. A real generation or `npm run db:index` uses the configured AI provider and can incur charges.
