import { PGlite } from "@electric-sql/pglite";
import { vector } from "@electric-sql/pglite/vector";
import { readFile, readdir } from "node:fs/promises";
import assert from "node:assert/strict";
const db = new PGlite({ extensions: { vector } });
await db.exec(
  `create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create table auth.users(id uuid primary key,email text,raw_user_meta_data jsonb default '{}');create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;grant usage on schema auth to authenticated,anon,service_role;grant execute on function auth.uid() to authenticated,anon,service_role;`,
);
await db.exec(
  await readFile("supabase/migrations/202612250001_core.sql", "utf8"),
);
await db.exec(
  `create schema storage;create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text,name text);alter table storage.objects enable row level security;create function storage.foldername(name text) returns text[] language sql immutable as $$select string_to_array(name,'/')$$;create schema realtime;create table realtime.messages(id uuid default gen_random_uuid(),extension text,topic text);alter table realtime.messages enable row level security;grant usage on schema storage,realtime to authenticated;grant all on storage.objects,realtime.messages to authenticated;create publication supabase_realtime;`,
);
await db.exec(
  await readFile(
    "supabase/migrations/202612250002_storage_realtime.sql",
    "utf8",
  ),
);
await db.exec(
  await readFile("supabase/migrations/202612250003_worker.sql", "utf8"),
);
for (const file of (await readdir("supabase/migrations"))
  .filter((f) => f.startsWith("20261226"))
  .sort())
  await db.exec(await readFile(`supabase/migrations/${file}`, "utf8"));
await db.exec(await readFile("supabase/seed.sql", "utf8"));
const owner = "10000000-0000-4000-8000-000000000001",
  other = "10000000-0000-4000-8000-000000000002",
  viewer = "10000000-0000-4000-8000-000000000003",
  editor = "10000000-0000-4000-8000-000000000004",
  trip = "20000000-0000-4000-8000-000000000001";
for (const [id, email] of [
  [owner, "owner@example.test"],
  [other, "other@example.test"],
  [viewer, "viewer@example.test"],
  [editor, "editor@example.test"],
])
  await db.query("insert into auth.users(id,email)values($1,$2)", [id, email]);
async function asUser(id) {
  await db.exec("reset role");
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [id]);
  await db.exec("set role authenticated");
}
let passed = 0;
function check(value, message) {
  assert.ok(value, message);
  passed++;
  process.stdout.write(`PASS ${message}\n`);
}
await asUser(owner);
await db.query(
  "insert into public.trips(id,owner_id,title,plan,start_date,end_date,currency,budget_minor)values($1,$2,'Private trip','{}','2027-01-02','2027-01-02','INR',10000)",
  [trip, owner],
);
check(
  (await db.query("select * from public.trips")).rows.length === 1,
  "Owner reads own trip",
);
await asUser(other);
check(
  (await db.query("select * from public.trips")).rows.length === 0,
  "Cross-user trip isolation",
);
check(
  (await db.query("select public.get_trip($1) as trip", [trip])).rows[0]
    .trip === null,
  "RPC cannot disclose another user trip",
);
await assert.rejects(() =>
  db.query("select public.save_trip($1,0,$2)", [
    trip,
    { title: "Unauthorized" },
  ]),
);
passed++;
process.stdout.write("PASS Unauthorized RPC update denied\n");
await asUser(owner);
await db.query(
  "insert into public.trip_collaborators(trip_id,user_id,role)values($1,$2,'viewer'),($1,$3,'editor')",
  [trip, viewer, editor],
);
await asUser(viewer);
check(
  (await db.query("select * from public.trips")).rows.length === 1,
  "Viewer can read invited trip",
);
await assert.rejects(() =>
  db.query("select public.save_trip($1,0,$2)", [
    trip,
    { title: "Viewer edit" },
  ]),
);
passed++;
process.stdout.write("PASS Viewer cannot edit trip\n");
await asUser(editor);
await db.query("select public.save_trip($1,0,$2)", [
  trip,
  { title: "Edited together" },
]);
check(
  (await db.query("select title,revision from public.trips")).rows[0]
    .revision === 1,
  "Editor can save with revision increment",
);
await assert.rejects(() =>
  db.query("select public.save_trip($1,0,$2)", [trip, { title: "Stale edit" }]),
);
passed++;
process.stdout.write("PASS Stale revision rejected\n");
await db.query("delete from public.trips where id=$1", [trip]);
check(
  (await db.query("select * from public.trips")).rows.length === 1,
  "Editor cannot delete owner trip",
);
await asUser(other);
await assert.rejects(() =>
  db.query(
    "insert into public.user_roles(user_id,role)values($1,'administrator')",
    [other],
  ),
);
passed++;
process.stdout.write("PASS User cannot escalate administrator role\n");
check(
  (await db.query("select * from public.audit_logs")).rows.length === 0,
  "Audit logs hidden from travellers",
);
await asUser(owner);
await db.query(
  "insert into public.expenses(trip_id,title,amount_minor,currency,category,date,paid_by,participants,created_by)values($1,'Lunch',100,'INR','food','2027-01-02','Alice',array['Alice','Bob','Cara'],$2)",
  [trip, owner],
);
const splits = (
  await db.query(
    "select participant,amount_minor from public.expense_splits order by participant",
  )
).rows;
check(
  splits.reduce((sum, s) => sum + Number(s.amount_minor), 0) === 100 &&
    Number(splits[0].amount_minor) === 34,
  "Transactional splits conserve every minor unit",
);
await asUser(other);
check(
  (await db.query("select * from public.expenses")).rows.length === 0,
  "Expenses isolated from outsiders",
);
check(
  (await db.query("select * from public.expense_splits")).rows.length === 0,
  "Expense splits isolated from outsiders",
);
await asUser(owner);
const inviteHash = "a".repeat(64);
await db.query(
  "insert into public.trip_invitations(trip_id,invited_by,email,role,token_hash)values($1,$2,'other@example.test','viewer',$3)",
  [trip, owner, inviteHash],
);
await asUser(viewer);
await assert.rejects(() =>
  db.query("select public.accept_invitation($1)", [inviteHash]),
);
passed++;
process.stdout.write("PASS Invitation bound to recipient email\n");
await asUser(other);
await db.query("select public.accept_invitation($1)", [inviteHash]);
check(
  (await db.query("select * from public.trips")).rows.length === 1,
  "Intended recipient accepts invitation",
);
await assert.rejects(() =>
  db.query("select public.accept_invitation($1)", [inviteHash]),
);
passed++;
process.stdout.write("PASS Invitation cannot be replayed\n");
await db.exec("reset role");
const tables = (
  await db.query(
    "select tablename,rowsecurity from pg_tables where schemaname='public'",
  )
).rows;
check(
  tables.length === 32 && tables.every((t) => t.rowsecurity),
  "All 32 requested tables have RLS",
);
await asUser(owner);
const itinerary = {
  overview: "Test",
  tips: [],
  packing: [],
  sources: [],
  budget: [],
  notices: [],
  days: [
    {
      id: "30000000-0000-4000-8000-000000000001",
      date: "2027-01-02",
      title: "Day",
      activities: [
        {
          id: "40000000-0000-4000-8000-000000000001",
          title: "Walk",
          description: "",
          startTime: "10:00",
          durationMinutes: 60,
          category: "activities",
          estimatedCostMinor: 0,
          location: "Jaipur",
          fixed: false,
          notes: "",
          alternatives: [],
        },
      ],
    },
  ],
};
await db.query("select public.save_trip($1,1,$2)", [trip, { itinerary }]);
await db.query(
  "insert into public.activity_votes(trip_id,activity_id,user_id,value)values($1,$2,$3,1)",
  [trip, itinerary.days[0].activities[0].id, owner],
);
itinerary.days[0].activities[0].title = "Updated walk";
await db.query("select public.save_trip($1,2,$2)", [trip, { itinerary }]);
check(
  (await db.query("select * from public.activity_votes")).rows.length === 1,
  "Activity votes survive itinerary edits",
);
itinerary.days[0].date = "2027-01-03";
await db.query("select public.save_trip($1,3,$2)", [
  trip,
  { plan: { startDate: "2027-01-03", endDate: "2027-01-03" }, itinerary },
]);
check(
  (await db.query("select date::text as date from public.trip_days")).rows[0]
    .date === "2027-01-03",
  "Plan and itinerary dates update atomically",
);
const documentPath = `${owner}/${trip}/private.pdf`;
await db.query(
  "insert into storage.objects(bucket_id,name)values('travel-documents',$1)",
  [documentPath],
);
await db.query(
  "insert into public.travel_documents(trip_id,owner_id,name,mime,size,path)values($1,$2,'Private ticket','application/pdf',100,$3)",
  [trip, owner, documentPath],
);
check(
  (await db.query("select * from storage.objects")).rows.length === 1,
  "Owner reads private storage object with metadata",
);
await asUser(viewer);
check(
  (await db.query("select * from storage.objects")).rows.length === 1,
  "Invited viewer can read trip documents",
);
await assert.rejects(() =>
  db.query(
    "insert into storage.objects(bucket_id,name)values('travel-documents',$1)",
    [`${viewer}/${trip}/forbidden.pdf`],
  ),
);
passed++;
process.stdout.write("PASS Viewer cannot upload trip documents\n");
await db.exec("reset role");
await db.query(
  "delete from public.trip_collaborators where trip_id=$1 and user_id=$2",
  [trip, other],
);
await asUser(other);
check(
  (await db.query("select * from storage.objects")).rows.length === 0,
  "Outsider cannot read private storage objects",
);
await assert.rejects(() =>
  db.query(
    "insert into realtime.messages(extension,topic)values('presence',$1)",
    [`trip:${trip}`],
  ),
);
passed++;
process.stdout.write("PASS Outsider cannot join trip presence\n");
await asUser(viewer);
await db.query(
  "insert into realtime.messages(extension,topic)values('presence',$1)",
  [`trip:${trip}`],
);
check(
  (await db.query("select * from realtime.messages")).rows.length === 1,
  "Invited viewer can join trip presence",
);
await asUser(owner);
const cancelledJob = "50000000-0000-4000-8000-000000000001";
await db.query(
  "insert into public.ai_generation_jobs(id,trip_id,user_id,idempotency_key,status)values($1,$2,$3,'cancelled-test','cancelled')",
  [cancelledJob, trip, owner],
);
await assert.rejects(() =>
  db.query("select public.save_generated_trip($1,4,$2)", [
    cancelledJob,
    itinerary,
  ]),
);
passed++;
process.stdout.write("PASS Clients cannot call privileged worker commit\n");
await db.exec("reset role;set role service_role");
await assert.rejects(() =>
  db.query("select public.save_generated_trip($1,4,$2)", [
    cancelledJob,
    itinerary,
  ]),
);
passed++;
process.stdout.write("PASS Cancelled generation cannot be committed\n");
await db.query(
  "update public.ai_generation_jobs set status='running',user_id=$2 where id=$1",
  [cancelledJob, editor],
);
await db.query(
  "delete from public.trip_collaborators where trip_id=$1 and user_id=$2",
  [trip, editor],
);
await assert.rejects(() =>
  db.query("select public.save_generated_trip($1,4,$2)", [
    cancelledJob,
    itinerary,
  ]),
);
passed++;
process.stdout.write("PASS Worker rechecks revoked editor access\n");
process.stdout.write(
  `\n${passed} database checks passed. PostgreSQL executed in PGlite; hosted Auth, Storage and Realtime require separate live verification.\n`,
);
await db.close();
