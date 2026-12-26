# Free deployment — 26 December 2026

URL: https://tripai-free.onrender.com

Render service `tripai-free` uses the explicitly verified `free` compute plan in Singapore. The deployed application commit is `0ef56d9`. Automatic deployment is off. No paid services were created.

The frontend, Express API, and BullMQ worker share one instance. Application credentials are stored in Render environment variables; administration tokens were not uploaded. Supabase's site URL and exact callback/reset redirects include the hosted origin, with local development callbacks retained.

Verification: Render reported `live`; health and readiness returned HTTP 200; the hosted worker emitted its startup message and Redis reported one generation worker. Local lint, type checking, API build, and 45 unit/API tests passed. Public browser checks covered the landing page, destination discovery, and login form. Authenticated itinerary generation, email confirmation delivery, and production load were not tested.

This free prototype sleeps after inactivity, pausing background work and reminders. The workspace's other free services share its monthly free-instance allowance. The existing free Redis database has no persistence. Gemini API calls remain subject to provider limits and billing. This deployment does not make the application an always-on production service.
