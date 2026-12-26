import { afterAll, expect, it } from "vitest";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import request from "supertest";

const directory = await mkdtemp(join(tmpdir(), "tripai-web-"));
await writeFile(
  join(directory, "index.html"),
  "<!doctype html><title>TripAI</title>",
);
await writeFile(join(directory, "app.js"), "window.tripai=true;");
process.env.NODE_ENV = "test";
process.env.DEMO_MODE = "true";
process.env.WEB_STATIC_DIR = directory;
const { createApp } = await import("../apps/api/src/app.ts");
const app = createApp();
afterAll(() => rm(directory, { recursive: true, force: true }));

it("serves SPA routes and assets while preserving API and asset errors", async () => {
  const page = await request(app).get("/auth/callback").accept("html");
  expect(page.status).toBe(200);
  expect(page.text).toContain("<title>TripAI</title>");
  expect(page.headers["content-security-policy"]).toContain(
    "frame-ancestors 'none'",
  );
  expect((await request(app).get("/app.js")).status).toBe(200);
  expect((await request(app).get("/missing.js")).status).toBe(404);
  const api = await request(app).get("/api/v1/unknown").accept("html");
  expect(api.status).toBe(404);
  expect(api.headers["content-type"]).toContain("application/json");
  expect((await request(app).get("/.env")).status).toBe(404);
});
