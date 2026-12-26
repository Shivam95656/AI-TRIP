// Opt-in: uses two existing dedicated test accounts; does not create or delete accounts.
import assert from "node:assert/strict";
import dotenv from "dotenv";
import { createClient } from "@supabase/supabase-js";
dotenv.config({ path: [".env.live", ".env"], quiet: true });
if (process.env.RUN_LIVE_TESTS !== "true") {
  console.log(
    "SKIP live integrations: set RUN_LIVE_TESTS=true in .env.live after provisioning isolated test accounts.",
  );
  process.exit(0);
}
const required = [
  "SUPABASE_URL",
  "SUPABASE_ANON_KEY",
  "LIVE_TEST_EMAIL_A",
  "LIVE_TEST_PASSWORD_A",
  "LIVE_TEST_EMAIL_B",
  "LIVE_TEST_PASSWORD_B",
  "LIVE_API_URL",
];
for (const name of required) assert.ok(process.env[name], `Missing ${name}`);
const clients = ["A", "B"].map(() =>
  createClient(process.env.SUPABASE_URL, process.env.SUPABASE_ANON_KEY, {
    auth: { persistSession: false },
  }),
);
const tokens = [];
for (const [i, suffix] of ["A", "B"].entries()) {
  const { data, error } = await clients[i].auth.signInWithPassword({
    email: process.env[`LIVE_TEST_EMAIL_${suffix}`],
    password: process.env[`LIVE_TEST_PASSWORD_${suffix}`],
  });
  assert.ifError(error);
  tokens.push(data.session.access_token);
}
const base = process.env.LIVE_API_URL.replace(/\/$/, "");
const request = (path, token, options = {}) =>
  fetch(base + path, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
      ...options.headers,
    },
    signal: AbortSignal.timeout(15000),
  });
let tripId;
try {
  const ready = await request("/ready", tokens[0]);
  assert.equal(ready.status, 200);
  console.log("PASS live API, database and Redis readiness");
  const start = new Date(Date.now() + 86400000 * 30).toISOString().slice(0, 10);
  const plan = {
    origin: "Delhi",
    destinations: ["Jaipur"],
    startDate: start,
    endDate: start,
    travellers: 2,
    budgetMinor: 100000,
    currency: "INR",
    transport: ["train"],
    accommodation: "mid-range",
    food: ["vegetarian"],
    interests: ["culture"],
    travelType: "group",
    accessibility: "",
    instructions: "Live integration test",
  };
  const response = await request("/trips", tokens[0], {
    method: "POST",
    body: JSON.stringify({ title: "Disposable live test", plan }),
  });
  assert.equal(response.status, 201, await response.clone().text());
  tripId = (await response.json()).data.id;
  const denied = await request(`/trips/${tripId}`, tokens[1]);
  assert.ok([403, 404].includes(denied.status));
  const { data, error } = await clients[1]
    .from("trips")
    .select("id")
    .eq("id", tripId);
  assert.ifError(error);
  assert.equal(data.length, 0);
  console.log("PASS live API and direct RLS cross-user isolation");
  const forbidden = await request("/admin/overview", tokens[1]);
  assert.equal(forbidden.status, 403);
  console.log("PASS live admin boundary");
  if (process.env.LIVE_TEST_AI === "true") {
    const job = await request(`/trips/${tripId}/generate`, tokens[0], {
      method: "POST",
      headers: { "Idempotency-Key": crypto.randomUUID() },
    });
    assert.equal(job.status, 202);
    const id = (await job.json()).data.id;
    let state;
    for (let i = 0; i < 60; i++) {
      await new Promise((r) => setTimeout(r, 3000));
      state = (await (await request(`/jobs/${id}`, tokens[0])).json()).data;
      if (["completed", "failed", "cancelled"].includes(state.status)) break;
    }
    assert.equal(state.status, "completed", state.error);
    console.log("PASS live queued Gemini generation (billable)");
  }
} finally {
  if (tripId) {
    const deleted = await request(`/trips/${tripId}`, tokens[0], {
      method: "DELETE",
    });
    assert.ok(
      deleted.ok,
      "Remove disposable live test trip manually: " + tripId,
    );
  }
  await Promise.all(clients.map((c) => c.auth.signOut()));
}
