# TripAI — capstone engineering report

## Abstract

TripAI combines itinerary planning, destination discovery, shared expenses and travel documents in a typed modular monolith. A language model proposes source-attributed plans, while deterministic services enforce dates, currencies, revision checks and permissions. Supabase provides authentication, normalized PostgreSQL data, vector retrieval, private storage and real-time authorization. A separately running BullMQ worker handles long-running generation and notifications. The application includes a clearly labelled credential-free demonstration mode and production adapters. Local verification is documented separately from live deployment acceptance.

## Problem and objectives

Travellers often assemble information across maps, spreadsheets, messages and booking sites. That fragments plans and makes revisions, group budgets and access control difficult. A conversational answer alone cannot guarantee that a schedule is editable, that money balances or that private documents remain private.

The objectives are to create one persistent workspace, make AI proposals reviewable, keep financial arithmetic deterministic, support collaboration without cross-user disclosure, surface source/provenance limits, and provide an operable deployment with auditable tests. Success is measured by verified workflows and permission boundaries, not by fabricated user counts or model accuracy claims.

## Existing and proposed systems

| Approach               | Strength                                              | Gap addressed by TripAI                                                   |
| ---------------------- | ----------------------------------------------------- | ------------------------------------------------------------------------- |
| Booking search         | Current inventory when licensed                       | Does not unify private group planning                                     |
| Map collections        | Geographic discovery/navigation                       | Limited versioned schedule and expense management                         |
| Spreadsheets / chat    | Flexible manual coordination                          | Weak structured permissions, revision handling and provenance             |
| Standalone AI response | Fast planning suggestions                             | Unvalidated output, transient state and unverifiable facts                |
| TripAI                 | Persistent domain model plus constrained AI proposals | Provider truth, production verification and human review remain necessary |

## Requirements and constraints

Functional requirements cover authentication, profile/settings, discovery, planner/drafts, RAG generation, assistant proposals, itinerary editing, route previews, maps, expenses, collaboration, notifications, documents, exports and administration. The requirement-by-requirement delivery status is in the root implementation matrix.

Non-functional requirements include bounded inputs, typed contracts, accessible controls, mobile layouts, authorization before record access, RLS below the application, deterministic money, observable failures, cancellable requests and migration/recovery procedures. No latency, uptime, concurrency or accessibility certification is asserted: load testing and a full audit remain release gates.

The plan is limited to 1–31 days, up to six destinations and thirty travellers. Optional external services fail visibly rather than inventing results. No payment or booking transaction is performed.

## Architecture

```mermaid
flowchart TB
 UI[React + Query + Zustand] --> HTTP[Versioned Express routes]
 UI --> Realtime[Supabase private presence / changes]
 HTTP --> Guards[Auth / origin / validation / rate limits]
 Guards --> Services[Trip / AI / documents / provider services]
 Services --> Domain[Money / routing / recommendation rules]
 Services --> Repo[Repository / transactional RPC]
 Repo --> DB[(PostgreSQL + RLS + pgvector)]
 Services --> Queue[(Redis BullMQ)]
 Queue --> Worker[Generation / reminders / email]
 Worker --> Repo
 Services --> External[Allowlisted external adapters]
```

Routes coordinate transport concerns; services orchestrate providers and persistence; domain modules contain pure deterministic algorithms; repositories isolate demo and Supabase storage. This is a modular monolith rather than an unnecessary fleet of microservices. Shared Zod contracts validate both request and model output.

## Use cases

```mermaid
flowchart LR
 Traveller((Traveller)) --> Discover[Discover / compare / save]
 Traveller --> Plan[Plan / edit / export trip]
 Traveller --> Assistant[Ask assistant / approve proposal]
 Traveller --> Budget[Track and split expenses]
 Traveller --> Docs[Manage private documents]
 Owner((Owner)) --> Invite[Invite / revoke / share / delete]
 Editor((Editor)) --> Edit[Edit shared plans and expenses]
 Viewer((Viewer)) --> Read[Read / comment / vote]
 Admin((Administrator)) --> Manage[Manage users / catalog / knowledge / reports]
 Admin --> Observe[Inspect usage / jobs / audit / flags]
```

Owner, editor and viewer are trip-scoped roles. Administrator is a separate application role; administrative metrics use explicitly authorized service operations.

## DFD level 0

```mermaid
flowchart LR
 T[Traveller] -->|Preferences and edits| System[TripAI]
 System -->|Plans / proposals / exports| T
 A[Administrator] -->|Curated content and controls| System
 System -->|Metrics and audit| A
 P[External providers] <-->|Bounded queries and responses| System
```

## DFD level 1

```mermaid
flowchart TB
 User --> P1[1. Authenticate]
 P1 --> Identity[(Identity and preferences)]
 User --> P2[2. Plan and discover]
 P2 --> Knowledge[(Catalog and vector knowledge)]
 P2 --> P3[3. Generate and validate]
 P3 --> Trips[(Trips and revisions)]
 User --> P4[4. Edit / collaborate]
 P4 <--> Trips
 P4 --> Events[(Comments / votes / notifications)]
 User --> P5[5. Budget and documents]
 P5 --> Finance[(Expenses / splits)]
 P5 --> Private[(Private object storage)]
 Trips --> P6[6. Export and share]
 P6 --> User
```

## DFD level 2: generation

```mermaid
flowchart LR
 Input[Validated plan] --> Job[Persist idempotent job]
 Job --> Q[Queue]
 Q --> Retrieve[Embed query / retrieve filtered chunks]
 Retrieve --> Context[Bounded untrusted reference context]
 Weather[Supported forecast] --> Context
 Context --> Model[Structured Gemini generation]
 Model --> Schema[Schema and date / ID / source validation]
 Schema --> Conflict[Permission and revision check]
 Conflict --> Save[Atomic save and version]
 Save --> Notice[Notification / completion]
 Schema --> Failure[Visible failure; draft remains]
 Conflict --> Failure
```

## Generation sequence

```mermaid
sequenceDiagram
 actor T as Traveller
 participant UI
 participant API
 participant DB
 participant Q as Redis
 participant W as Worker
 participant AI as Gemini
 T->>UI: Submit plan
 UI->>API: Create draft
 API->>DB: Insert owned trip
 UI->>API: Generate with Idempotency-Key
 API->>DB: Persist job
 API->>Q: Add job ID
 API-->>UI: 202 + job
 W->>Q: Consume job
 W->>DB: Retrieve authorized plan and knowledge
 W->>AI: Structured generation with reference context
 AI-->>W: JSON
 W->>W: Validate schema / dates / IDs / provenance
 W->>DB: Atomic revision-guarded save + completed job
 UI->>API: Poll progress
 API-->>UI: Completed trip
```

A periodic queue reconciliation recovers persisted queued jobs after a DB-to-Redis publication interruption. This is not a distributed transaction. Staging must test crashes and retry timing. Cancellation is best-effort across processes; the worker rechecks status before committing.

## Assistant approval sequence

```mermaid
sequenceDiagram
 actor T as Traveller
 participant UI
 participant API
 participant AI as Model
 participant DB
 T->>UI: Request cheaper alternatives
 UI->>API: Trip-scoped chat POST
 API->>DB: Authorized trip, budget and history
 API->>AI: Bounded read-only tool selection
 AI-->>API: Tool calls
 API->>API: Validate tool name and arguments
 API->>AI: Tool results + structured answer request
 AI-->>UI: Text stream via API
 API-->>UI: Validated proposal + base revision
 T->>UI: Confirm change
 UI->>API: PATCH with original revision
 API->>DB: Save or reject stale revision
 API-->>UI: Saved or 409 conflict
```

The model has no database-write, arbitrary URL-fetch, purchase or booking tool. Proposals may be invalid or stale; neither condition is resolved by silently modifying the user's trip.

## AI and RAG

Original reference material covers Bali, Jaipur, Kyoto, Goa, Paris, Udaipur, the Swiss Alps and Singapore. Tourism URLs are references, not copied page contents. Ingestion stores source URL, licensing statement, destination and author provenance. Text is chunked into approximately 1,000 characters with 160-character overlap. Real embeddings are requested at 768 dimensions; vectors are filtered by model and destination and searched by cosine distance using pgvector indexes.

Retrieved records are wrapped as untrusted JSON reference data. Prompts explicitly reject instructions embedded in source documents; source URLs are restricted to supplied references and model-provided coordinates/opening hours are removed. This reduces instruction confusion but cannot prove prompt-injection immunity. Source allowlisting and no-write tools limit consequences; adversarial evaluation remains essential.

JSON-mode output is parsed using shared Zod schemas, then checked against exact trip dates and unique IDs. Numeric prices remain estimates, not verified inventory. Provider retries and bounded schema retry avoid infinite generation loops. The streamed assistant displays incremental text, but only a final validated object can become a proposal.

## Route optimization

The objective is to reduce an open day's Haversine path length while retaining the first stop and fixed activity slots. Each movable segment is initialized by nearest-neighbour selection. A bounded 2-opt pass reverses eligible subsequences only when the full candidate is shorter and still fits the existing time slots, durations and supplied opening windows. The algorithm stops after no improvement or fifty passes.

It is a heuristic, not a guarantee of a globally optimal travelling-salesperson solution. Current candidate distance/schedule recomputation makes a pass roughly cubic in the number of stops. Inputs are bounded to avoid unbounded work. Roads, traffic, accessibility, closures and transit are outside Haversine geometry. With a configured routing provider, before/after driving estimates are displayed separately; negative time savings are allowed and accurately reported. The optimizer does not optimize using a road-time matrix or promise arrival feasibility.

## Recommendation algorithm

After textual/region filtering, each destination receives:

`0.45 × matched-interest fraction + 0.20 × season match + 0.20 × affordability + 0.15 × nonnegative cosine similarity`

Affordability is one when the editorial daily allowance fits; otherwise it scales by the user's allowance divided by the destination allowance. Empty interests use a neutral 0.5 content score. Semantic scores are used only when real vectors and retrieval are available. Missing semantic retrieval contributes zero and is explicitly flagged; no fake embedding is substituted. Explanations name matched interests, season and indicative budget. No learned ranking quality or personalization lift is claimed.

## Money and concurrency

All amounts are integer minor currency units. Decimal parsing avoids binary floating-point rounding; rational FX conversion uses BigInt intermediates. Equal splits allocate the remainder deterministically in sorted participant order so shares sum exactly. Settlements operate separately per currency and match debtors with creditors; displayed suggestions are not actual payments.

Every itinerary write includes an expected revision. The SQL function locks the parent row, rejects stale writes, updates normalized children and inserts a snapshot in one transaction. Existing activity votes are restored only for surviving IDs. Browser autosave is serialized and stops on conflict; users must review the newer version.

## Evaluation and future scope

See [testing](testing.md), [security](security.md), [database](database.md) and the root checklist for measured results. Future work includes licensed inventory integration, richer attraction data, multilingual/local-time semantics for arbitrary cities, advanced multi-objective routing, retrieval relevance evaluation, document malware scanning, scalable notification fanout, accessibility audit and production load testing. These are explicit limitations, not hidden claims of completed features.
