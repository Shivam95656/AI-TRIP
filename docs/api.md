# REST and streaming API

Base path: `/api/v1`. Run the API and open `/api/v1/docs` for Swagger; `/api/v1/openapi.json` serves the machine-readable document. Core body schemas are generated from Zod; remaining endpoint field details below supplement the route index.

## Transport conventions

Production uses `Authorization: Bearer <Supabase access token>`. The API validates the token and resolves the profile and role; callers cannot claim administrator through a JSON field. Explicit demo mode uses a signed cookie scoped to `/api` and never requires a fake login password. Public routes are health/readiness, configuration, catalog and public-token lookup.

Success is `{ "data": ... }`, optionally with `meta: {page,limit,total}`. Errors are `{ "error": { "code": "...", "message": "...", "requestId": "..." } }`. Exports, signed downloads and SSE are deliberate exceptions. API responses are no-store. CORS must match the configured web origin. JSON writes use `Content-Type: application/json`; file uploads use multipart field `file`.

| Status          | Meaning                                                                   |
| --------------- | ------------------------------------------------------------------------- |
| 200 / 201 / 202 | Read/update success / created / generation queued                         |
| 400 / 413 / 422 | Invalid JSON / too large / invalid input                                  |
| 401 / 403 / 404 | Authentication / insufficient rights / unavailable or inaccessible record |
| 409             | Stale revision; reload and review before retrying                         |
| 429             | Rate limit; wait before retrying                                          |
| 502 / 503       | Provider rejection, disabled feature or unavailable dependency            |

## Principal resources

| Endpoint                                                      | Behavior / minimum trip role                                                                                         |
| ------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `GET /auth/me`, `PATCH /auth/profile`                         | Current authenticated user; profile body `{name}`                                                                    |
| `POST /auth/avatar`, `DELETE /auth/account`                   | Private avatar multipart; deletion body `{confirmation:"DELETE"}`                                                    |
| `GET/POST /trips`                                             | Own and shared list; new owned draft                                                                                 |
| `GET/PATCH/DELETE /trips/:id`                                 | Read / editor revision-guarded patch / owner deletion                                                                |
| `POST /trips/:id/generate`                                    | Editor; requires 8–120 character `Idempotency-Key`; returns job                                                      |
| `GET/DELETE /jobs/:id`                                        | Initiating user job status / best-effort cancel                                                                      |
| `GET /trips/:id/versions`                                     | Saved itinerary snapshots for trip participants                                                                      |
| `POST /trips/:id/optimize`                                    | Editor; `{dayId}` returns preview and baseRevision; does not save                                                    |
| `GET /trips/:id/warnings`                                     | Deterministic schedule/budget checks                                                                                 |
| `GET /trips/:id/context`                                      | Supported forecast and external discovery links                                                                      |
| `GET/POST /trips/:id/expenses`                                | Reader list/summary; editor actual expense creation                                                                  |
| `PATCH/DELETE /trips/:id/expenses/:expenseId`                 | Editor update/delete                                                                                                 |
| `GET/POST /trips/:id/comments`                                | Participants; create body `{body}`                                                                                   |
| `GET /trips/:id/collaborators`                                | Participants, comments/votes membership context                                                                      |
| `POST /trips/:id/invitations`                                 | Owner; `{email,role:"editor" or "viewer"}`                                                                           |
| `POST /invitations/:token/accept`                             | Authenticated recipient, email-bound and one-time                                                                    |
| `DELETE /trips/:id/collaborators/:member`                     | Owner revocation; member is collaborator record ID                                                                   |
| `POST /trips/:id/votes`                                       | Participant; `{activityId,value:1 or -1}`                                                                            |
| `GET/POST /trips/:id/documents`                               | Reader list / editor upload                                                                                          |
| `GET/DELETE /trips/:id/documents/:documentId`                 | Authorized download / editor delete                                                                                  |
| `GET /trips/:id/export/:format`                               | Formats: `pdf`, `expenses.pdf`, `csv`, `ics`                                                                         |
| `POST/DELETE /trips/:id/share`                                | Owner create/revoke public links                                                                                     |
| `GET /public/:token`                                          | Expiring public itinerary, sanitized of private notes                                                                |
| `GET/POST /trips/:id/chat`                                    | Per-user trip conversation; POST streams SSE                                                                         |
| `GET/PUT /preferences`                                        | Interests/currency and notification preferences                                                                      |
| `GET /saved`, `PUT /saved/:slug`                              | Personal wishlist; body `{saved:boolean}`                                                                            |
| `GET /notifications`, `PATCH /notifications/read`             | Current user's notifications                                                                                         |
| `GET /destinations`, `GET /recommendations`                   | Public catalog; authenticated preference/semantic ranking                                                            |
| `GET /places`, `GET /nearby`, `POST /routes`, `GET /exchange` | Bounded configured provider adapters; no arbitrary remote URL                                                        |
| `POST /reports`                                               | `{contentType,contentId?,reason}`                                                                                    |
| `/admin/*`                                                    | Administrator only; overview, paginated records, user actions, catalog edits, knowledge ingestion, reports and flags |

List trips accepts `page`, `limit` (maximum 100), `search` and `status`; repository currently caps source list at 200 records. Admin resource views use 30 rows per page. Large-scale server-side pagination remains an enhancement. Discovery accepts query, region, month, interests and indicative daily INR budget.

## Create a draft

```json
{
  "title": "A thoughtful Jaipur weekend",
  "plan": {
    "origin": "Delhi",
    "destinations": ["Jaipur"],
    "startDate": "2027-02-12",
    "endDate": "2027-02-14",
    "travellers": 2,
    "budgetMinor": 3000000,
    "currency": "INR",
    "transport": ["train"],
    "accommodation": "mid-range",
    "food": ["vegetarian"],
    "interests": ["Culture", "Food"],
    "travelType": "couple",
    "accessibility": "Step-free access preferred",
    "instructions": "Keep afternoons relaxed"
  }
}
```

Dates are real YYYY-MM-DD dates and the inclusive duration is at most 31 days. Money is integer minor units: INR 3000000 is ₹30,000; JPY uses one unit per yen. No model or frontend float calculation is authoritative for expenses.

Patch a trip using `{ "revision": 4, "title": "Updated title" }` or a validated complete itinerary. A successful save increments the revision. A 409 must not be retried automatically with a guessed new revision; the user reviews competing changes first.

## Chat stream

POST `{ "message": "Suggest a cheaper first activity" }`. SSE events are `status` (`{stage}`), `token` (`{text}`), `result` (validated answer/proposal), `done` (`{}`) and `error` (`{message}`). Comment heartbeats keep the stream alive. The client must abort the fetch on cancellation and treat streamed text as plain text. A final proposal contains a full validated itinerary, base revision and optional revised plan. The client displays revised route, dates, group, budget and preferences before confirmation. Only a subsequent explicit confirmed PATCH changes the stored itinerary. Assistant history remains private to the user within the trip.

## Idempotency and failure behavior

Generation idempotency is persisted with the user/job in production. Redis uses the same job ID. Concurrent live inserts are constrained by unique indexes; a race can return a conflict and must be retried with the same key. Queued DB jobs are reconciled periodically if queue publication fails. There is no claim of distributed exactly-once execution; the revision guard and completion transaction protect the saved result.

Upload, invitation and email failures must remain visible to users/operators. Optional provider absence returns explicit unavailable data or a 503; the frontend does not invent bookings or weather. Swagger's route index is supplemented by source validation schemas and this reference, not a promise that all provider responses share one generic schema.
