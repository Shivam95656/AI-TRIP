import { beforeAll, describe, it, expect } from "vitest";
import request from "supertest";
import { randomUUID } from "node:crypto";
import { plan } from "./fixtures.ts";
import type { Trip } from "@tripai/shared";
process.env.NODE_ENV = "test";
process.env.DEMO_MODE = "true";
const { createApp } = await import("../apps/api/src/app.ts");
const app = createApp(),
  alice = request.agent(app),
  bob = request.agent(app);
let trip: Trip;
beforeAll(async () => {
  await alice.get("/api/v1/auth/me");
  await bob.get("/api/v1/auth/me");
});
describe.sequential("real HTTP API workflows", () => {
  it("creates isolated signed-cookie demo sessions", async () => {
    const a = await alice.get("/api/v1/auth/me"),
      b = await bob.get("/api/v1/auth/me");
    expect(a.body.data.demo).toBe(true);
    expect(a.body.data.user.id).not.toBe(b.body.data.user.id);
    expect(a.headers["cache-control"]).toBe("no-store");
  });
  it("validates trip creation and persists a draft", async () => {
    expect(
      (await alice.post("/api/v1/trips").send({ title: "Invalid", plan: {} }))
        .status,
    ).toBe(422);
    const response = await alice
      .post("/api/v1/trips")
      .send({ title: "Test Jaipur journey", plan });
    expect(response.status).toBe(201);
    trip = response.body.data;
    expect(trip.status).toBe("draft");
    expect((await alice.get("/api/v1/trips")).body.data).toHaveLength(1);
  });
  it("denies cross-user reads, edits, expenses, documents and deletion", async () => {
    for (const path of [
      "",
      "/expenses",
      "/documents",
      "/comments",
      "/versions",
    ])
      expect((await bob.get(`/api/v1/trips/${trip.id}${path}`)).status).toBe(
        404,
      );
    expect(
      (
        await bob
          .patch(`/api/v1/trips/${trip.id}`)
          .send({ revision: 0, title: "Stolen" })
      ).status,
    ).toBe(404);
    expect((await bob.delete(`/api/v1/trips/${trip.id}`)).status).toBe(404);
  });
  it("generates a validated itinerary as an observable job", async () => {
    const response = await alice
      .post(`/api/v1/trips/${trip.id}/generate`)
      .set("Idempotency-Key", randomUUID())
      .send({});
    expect(response.status).toBe(202);
    const jobId = response.body.data.id;
    let job = response.body.data;
    for (
      let i = 0;
      i < 40 && job.status !== "completed" && job.status !== "failed";
      i++
    ) {
      await new Promise((r) => setTimeout(r, 25));
      job = (await alice.get(`/api/v1/jobs/${jobId}`)).body.data;
    }
    expect(job.status).toBe("completed");
    expect((await bob.get(`/api/v1/jobs/${jobId}`)).status).toBe(404);
    trip = (await alice.get(`/api/v1/trips/${trip.id}`)).body.data;
    expect(trip.itinerary?.days).toHaveLength(3);
    expect(trip.revision).toBe(1);
  });
  it("rejects stale saves and retains version history", async () => {
    const stale = await alice
      .patch(`/api/v1/trips/${trip.id}`)
      .send({ revision: 0, title: "Stale" });
    expect(stale.status).toBe(409);
    const itinerary = structuredClone(trip.itinerary!);
    itinerary.days[0].activities[0].notes = "PRIVATE NOTE";
    const updated = await alice
      .patch(`/api/v1/trips/${trip.id}`)
      .send({ revision: trip.revision, itinerary });
    expect(updated.status).toBe(200);
    trip = updated.body.data;
    expect(
      (await alice.get(`/api/v1/trips/${trip.id}/versions`)).body.data.length,
    ).toBe(2);
  });
  it("calculates expenses and fair group settlements through the backend", async () => {
    const response = await alice
      .post(`/api/v1/trips/${trip.id}/expenses`)
      .send({
        title: "Lunch",
        amountMinor: 10001,
        currency: "INR",
        category: "food",
        date: "2027-02-01",
        paidBy: "Alice",
        participants: ["Alice", "Bob", "Cara"],
      });
    expect(response.status).toBe(201);
    const budget = (await alice.get(`/api/v1/trips/${trip.id}/expenses`)).body
      .data;
    expect(budget.summary.actualMinor).toBe(10001);
    expect(budget.summary.settlements.transfers).toHaveLength(2);
    const edited = await alice
      .patch(`/api/v1/trips/${trip.id}/expenses/${response.body.data.id}`)
      .send({ ...response.body.data, amountMinor: 12000 });
    expect(edited.status).toBe(200);
  });
  it("streams assistant suggestions without mutating a saved trip", async () => {
    const before = (await alice.get(`/api/v1/trips/${trip.id}`)).body.data;
    const response = await alice
      .post(`/api/v1/trips/${trip.id}/chat`)
      .send({ message: "Suggest a cheaper activity" });
    expect(response.status).toBe(200);
    expect(response.headers["content-type"]).toContain("text/event-stream");
    expect(response.text).toContain("event: result");
    expect(response.text).toContain("baseRevision");
    expect(
      (await alice.get(`/api/v1/trips/${trip.id}`)).body.data.revision,
    ).toBe(before.revision);
    expect(
      (await alice.get(`/api/v1/trips/${trip.id}/chat`)).body.data,
    ).toHaveLength(2);
  });
  it("supports authenticated comments and rejects real invitations in demo", async () => {
    expect(
      (
        await alice
          .post(`/api/v1/trips/${trip.id}/comments`)
          .send({ body: "A shared idea" })
      ).status,
    ).toBe(200);
    expect(
      (await alice.get(`/api/v1/trips/${trip.id}/comments`)).body.data,
    ).toHaveLength(1);
    expect(
      (
        await alice
          .post(`/api/v1/trips/${trip.id}/invitations`)
          .send({ email: "bob@example.test", role: "editor" })
      ).status,
    ).toBe(503);
  });
  it("allows private document access only to the owning session", async () => {
    const uploaded = await alice
      .post(`/api/v1/trips/${trip.id}/documents`)
      .attach("file", Buffer.from("%PDF-1.7\nTest fixture"), {
        filename: "ticket.pdf",
        contentType: "application/pdf",
      });
    expect(uploaded.status).toBe(201);
    const id = uploaded.body.data.id;
    expect(
      (await bob.get(`/api/v1/trips/${trip.id}/documents/${id}`)).status,
    ).toBe(404);
    expect(
      (await alice.get(`/api/v1/trips/${trip.id}/documents/${id}`)).headers[
        "content-type"
      ],
    ).toContain("application/pdf");
    expect(
      (await alice.delete(`/api/v1/trips/${trip.id}/documents/${id}`)).status,
    ).toBe(200);
    const invalid = await alice
      .post(`/api/v1/trips/${trip.id}/documents`)
      .attach("file", Buffer.from("<script>alert(1)</script>"), {
        filename: "fake.pdf",
        contentType: "application/pdf",
      });
    expect(invalid.status).toBe(422);
  });
  it("exports valid PDF, CSV and ICS files with private response headers", async () => {
    for (const format of ["pdf", "expenses.pdf", "csv", "ics"]) {
      const response = await alice.get(
        `/api/v1/trips/${trip.id}/export/${format}`,
      );
      expect(response.status).toBe(200);
      expect(response.headers["content-disposition"]).toContain("attachment");
      expect(response.headers["cache-control"]).toBe("no-store");
    }
  });
  it("shares a sanitized read-only itinerary with a revocable token", async () => {
    const result = await alice.post(`/api/v1/trips/${trip.id}/share`).send({});
    expect(result.status).toBe(200);
    const token = result.body.data.url.split("/").pop();
    const shared = await request(app).get(`/api/v1/public/${token}`);
    expect(shared.status).toBe(200);
    expect(JSON.stringify(shared.body)).not.toContain("PRIVATE NOTE");
    expect(shared.body.data.plan).toBeUndefined();
    expect((await alice.delete(`/api/v1/trips/${trip.id}/share`)).status).toBe(
      200,
    );
    expect((await request(app).get(`/api/v1/public/${token}`)).status).toBe(
      404,
    );
  });
  it("enforces admin authorization and safe provider failures", async () => {
    expect((await alice.get("/api/v1/admin/overview")).status).toBe(403);
    const places = await alice.get("/api/v1/places?q=Jaipur");
    expect(places.status).toBe(200);
    expect(places.body.data.available).toBe(false);
    expect(
      (
        await alice
          .post(`/api/v1/trips/${trip.id}/optimize`)
          .send({ dayId: trip.itinerary!.days[0].id })
      ).status,
    ).toBe(422);
  });
  it("blocks cross-origin state changes and provides standard errors", async () => {
    const response = await alice
      .post("/api/v1/trips")
      .set("Origin", "https://attacker.example")
      .send({ title: "bad", plan });
    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe("ORIGIN_REJECTED");
    expect(response.body.error.requestId).toBeTruthy();
    expect((await alice.get("/api/v1/missing")).body.error.code).toBe(
      "NOT_FOUND",
    );
  });
  it("persists profile, preferences, saved places and notification reads", async () => {
    expect(
      (await alice.patch("/api/v1/auth/profile").send({ name: "Asha" })).body
        .data.name,
    ).toBe("Asha");
    await alice.put("/api/v1/saved/jaipur").send({ saved: true });
    expect((await alice.get("/api/v1/saved")).body.data).toEqual(["jaipur"]);
    expect((await bob.get("/api/v1/saved")).body.data).toEqual([]);
    await alice
      .put("/api/v1/preferences")
      .send({ interests: ["Culture"], currency: "INR", email: false });
    expect(
      (await alice.get("/api/v1/preferences")).body.data.interests,
    ).toEqual(["Culture"]);
    await alice.patch("/api/v1/notifications/read").send({});
    expect(
      (await alice.get("/api/v1/notifications")).body.data.every(
        (n: { read: boolean }) => n.read,
      ),
    ).toBe(true);
  });
  it("deletes an account only with explicit confirmation and removes owned data", async () => {
    expect(
      (await alice.delete("/api/v1/auth/account").send({ confirmation: "no" }))
        .status,
    ).toBe(422);
    expect(
      (
        await alice
          .delete("/api/v1/auth/account")
          .send({ confirmation: "DELETE" })
      ).status,
    ).toBe(200);
    expect((await alice.get("/api/v1/trips")).body.data).toEqual([]);
  });
});
