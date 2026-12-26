# Database and ER reference

All 32 application tables use PostgreSQL RLS. UUIDs identify records; singleton per-user preferences use the user UUID as primary key. Foreign keys enforce ownership/parent relationships and cascade deletion where appropriate. SQL migrations are the authoritative column-level reference.

## Entity relationship diagram

```mermaid
erDiagram
  profiles {
    uuid id PK
  }
  user_preferences {
    uuid user_id PK
  }
  user_roles {
    uuid id PK
  }
  destinations {
    uuid id PK
  }
  attractions {
    uuid id PK
  }
  trips {
    uuid id PK
  }
  trip_days {
    uuid id PK
  }
  itinerary_activities {
    uuid id PK
  }
  itinerary_versions {
    uuid id PK
  }
  trip_collaborators {
    uuid id PK
  }
  trip_invitations {
    uuid id PK
  }
  trip_comments {
    uuid id PK
  }
  activity_votes {
    uuid id PK
  }
  expenses {
    uuid id PK
  }
  expense_splits {
    uuid id PK
  }
  settlements {
    uuid id PK
  }
  wishlists {
    uuid id PK
  }
  saved_destinations {
    uuid id PK
  }
  chat_sessions {
    uuid id PK
  }
  chat_messages {
    uuid id PK
  }
  notifications {
    uuid id PK
  }
  notification_preferences {
    uuid user_id PK
  }
  travel_documents {
    uuid id PK
  }
  knowledge_documents {
    uuid id PK
  }
  knowledge_chunks {
    uuid id PK
  }
  destination_embeddings {
    uuid id PK
  }
  ai_generation_jobs {
    uuid id PK
  }
  ai_usage_logs {
    uuid id PK
  }
  public_share_links {
    uuid id PK
  }
  content_reports {
    uuid id PK
  }
  audit_logs {
    uuid id PK
  }
  feature_flags {
    uuid id PK
  }
  profiles ||--o{ user_preferences : relates
  profiles ||--o{ user_roles : relates
  destinations ||--o{ attractions : relates
  profiles ||--o{ trips : relates
  trips ||--o{ trip_days : relates
  trip_days ||--o{ itinerary_activities : relates
  trips ||--o{ itinerary_activities : relates
  profiles ||--o{ itinerary_versions : relates
  trips ||--o{ itinerary_versions : relates
  profiles ||--o{ trip_collaborators : relates
  trips ||--o{ trip_collaborators : relates
  profiles ||--o{ trip_invitations : relates
  trips ||--o{ trip_invitations : relates
  profiles ||--o{ trip_comments : relates
  trips ||--o{ trip_comments : relates
  itinerary_activities ||--o{ activity_votes : relates
  profiles ||--o{ activity_votes : relates
  trips ||--o{ activity_votes : relates
  profiles ||--o{ expenses : relates
  trips ||--o{ expenses : relates
  expenses ||--o{ expense_splits : relates
  trips ||--o{ expense_splits : relates
  trips ||--o{ settlements : relates
  profiles ||--o{ wishlists : relates
  profiles ||--o{ saved_destinations : relates
  wishlists ||--o{ saved_destinations : relates
  profiles ||--o{ chat_sessions : relates
  trips ||--o{ chat_sessions : relates
  chat_sessions ||--o{ chat_messages : relates
  profiles ||--o{ chat_messages : relates
  profiles ||--o{ notifications : relates
  trips ||--o{ notifications : relates
  profiles ||--o{ notification_preferences : relates
  profiles ||--o{ travel_documents : relates
  trips ||--o{ travel_documents : relates
  knowledge_documents ||--o{ knowledge_chunks : relates
  destinations ||--o{ destination_embeddings : relates
  profiles ||--o{ ai_generation_jobs : relates
  trips ||--o{ ai_generation_jobs : relates
  profiles ||--o{ ai_usage_logs : relates
  trips ||--o{ public_share_links : relates
  profiles ||--o{ content_reports : relates
  profiles ||--o{ audit_logs : relates
```

Auth users are managed by Supabase and have a one-to-one application profile. Private Storage objects and Realtime messages live in provider-owned schemas, outside the 32 application tables. Expense receipt pointers also reference travel_documents via an added FK.

## Data dictionary

| Table                      | Responsibility                                                            |
| -------------------------- | ------------------------------------------------------------------------- |
| `profiles`                 | Public-facing account name and private avatar pointer                     |
| `user_preferences`         | Interests, currency and travel preferences                                |
| `user_roles`               | Application role assignments                                              |
| `destinations`             | Published editorial catalog and flexible display metadata                 |
| `attractions`              | Curated attraction references; no fabricated coordinates                  |
| `trips`                    | Owned plan, dates, budget, revision and overview                          |
| `trip_days`                | Normalized itinerary dates and order                                      |
| `itinerary_activities`     | Normalized stops, durations, costs, provenance and notes                  |
| `itinerary_versions`       | Immutable saved JSON snapshots per revision                               |
| `trip_collaborators`       | Trip-specific editor or viewer grants                                     |
| `trip_invitations`         | Hashed email-bound expiring invitations                                   |
| `trip_comments`            | Attributed shared conversation                                            |
| `activity_votes`           | Per-user vote on an activity                                              |
| `expenses`                 | Actual integer-minor-unit expenses                                        |
| `expense_splits`           | Transactionally derived equal shares                                      |
| `settlements`              | Reserved settlement records; UI suggestions are computed and not payments |
| `wishlists`                | Schema for named lists; current UI uses one saved collection              |
| `saved_destinations`       | Per-user saved destination slugs                                          |
| `chat_sessions`            | Private user-and-trip assistant sessions                                  |
| `chat_messages`            | Conversation text; model output remains untrusted                         |
| `notifications`            | Private in-app events and email delivery outbox status                    |
| `notification_preferences` | Per-kind controls and opt-in email                                        |
| `travel_documents`         | Private storage metadata, not public URLs                                 |
| `knowledge_documents`      | Original/licensed knowledge with source metadata                          |
| `knowledge_chunks`         | Chunks and real embeddings                                                |
| `destination_embeddings`   | Semantic vectors with embedding model identity                            |
| `ai_generation_jobs`       | Durable progress, errors and idempotency keys                             |
| `ai_usage_logs`            | Server-recorded tokens and estimated cost                                 |
| `public_share_links`       | Hashed expiring/revocable share tokens                                    |
| `content_reports`          | User reports and moderation state                                         |
| `audit_logs`               | Administrative and trip operation audit                                   |
| `feature_flags`            | Operator kill switches                                                    |

JSONB is used for the flexible input plan, source/provider metadata and immutable itinerary snapshots. Core days, activities, comments, roles, expenses, splits and document records are normalized. Metadata is not a substitute for foreign-key authorization.

## Transactions, indexes and permissions

- `save_trip` locks the trip row, checks expected revision and editor rights, replaces normalized itinerary rows transactionally, preserves votes for surviving IDs and records a new snapshot/audit entry. Direct clients cannot bypass the revision check by updating trips.
- `save_generated_trip` is service-role only. It rechecks the initiating user's edit access and job cancellation status before committing generation and completion together.
- `accept_invitation` locks the invitation and verifies Auth email, expiry and unused status; acceptance cannot be replayed.
- `ingest_knowledge` / `replace_document_chunks` commit documents and vectors together. The latter is service-role only for controlled reindexing.
- Expense triggers maintain shares and enforce receipt/trip membership. Remainders are deterministic and preserve the total.
- B-tree indexes cover owner/date listing, collaborators, day/activity positions, expenses and unread notifications. HNSW indexes cover 768-dimensional cosine retrieval. Reindex all vectors when changing model or dimension; never mix different model spaces.
- Storage uses private buckets and path-plus-record authorization. The policy explicitly references `storage.objects.name`, avoiding ambiguous references to document display names.
- Realtime presence uses private `trip:<uuid>` topics with the same trip access helper. Replication publication includes selected collaboration tables; actual websocket delivery must be tested against hosted Supabase.

## Setup and seed

Apply every file in `supabase/migrations` in filename order. Core schema precedes Storage/Realtime and later corrective migrations. `supabase/seed.sql` upserts eight destinations and original knowledge with source attribution; it creates no privileged user or placeholder embedding. Run `npm run db:index` with real server credentials to embed the knowledge and catalog. Do not reapply seed casually to a production catalog: reviewed editorial data may have changed.

For local tests, `npm run db:test` uses PGlite/pgvector, minimal Auth/Storage/Realtime schemas and actual policies/RPCs. It executes all migrations and seed. The fake hosted-service tables are test fixtures, not replacements for Supabase infrastructure.

## First administrator

After a trusted account has signed up and verified its email, use the protected Supabase SQL editor as project operator. Substitute that exact user's UUID after checking their identity:

```sql
insert into public.user_roles(user_id, role)
values ('VERIFIED_USER_UUID'::uuid, 'administrator')
on conflict(user_id, role) do nothing;
```

There is no default administrator password or demo admin bypass. Subsequent UI role changes require an existing administrator and a separate target account. Protect the project dashboard and service-role key with appropriate operator controls.

## Retention and lifecycle

Account and trip deletion cascade related records; private Storage objects are removed through the application before deleting metadata. Hosted provider failures can leave orphaned objects and need reconciliation. Version/chat/audit history currently has no scheduled retention purge. Define a reviewed policy before public collection. See deployment documentation for separate DB and Storage backups; a restore drill remains mandatory.
