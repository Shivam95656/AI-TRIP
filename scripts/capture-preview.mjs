import { chromium } from "@playwright/test";
import { mkdir } from "node:fs/promises";
const browser = await chromium.launch({ headless: true });
await mkdir("docs/screenshots", { recursive: true });
for (const [name, viewport] of [
  ["desktop", { width: 1440, height: 1100 }],
  ["mobile", { width: 390, height: 844 }],
]) {
  const page = await browser.newPage({ viewport });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("http://localhost:5173/");
  await page.getByRole("heading", { name: /The world is waiting/ }).waitFor();
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({
    path: `docs/screenshots/landing-${name}.png`,
    fullPage: true,
  });
  await page.goto("http://localhost:5173/app");
  await page.getByRole("heading", { name: /Hello,/ }).waitFor();
  await page.screenshot({
    path: `docs/screenshots/dashboard-${name}.png`,
    fullPage: true,
  });
  const plan = {
    origin: "Delhi",
    destinations: ["Jaipur"],
    startDate: "2027-02-12",
    endDate: "2027-02-14",
    travellers: 2,
    budgetMinor: 3000000,
    currency: "INR",
    transport: ["Train"],
    accommodation: "Boutique hotel",
    food: ["Vegetarian"],
    interests: ["Culture", "Food"],
    travelType: "couple",
    accessibility: "",
    instructions: "A relaxed pace",
  };
  const created = await page.request.post(
    "http://localhost:5173/api/v1/trips",
    { data: { title: "A slower weekend in Jaipur", plan } },
  );
  if (!created.ok()) throw new Error("Preview trip creation failed");
  const trip = (await created.json()).data;
  const queued = await page.request.post(
    `http://localhost:5173/api/v1/trips/${trip.id}/generate`,
    { headers: { "Idempotency-Key": crypto.randomUUID() } },
  );
  const job = (await queued.json()).data;
  for (let i = 0; i < 50; i++) {
    const result = await page.request.get(
      `http://localhost:5173/api/v1/jobs/${job.id}`,
    );
    const state = (await result.json()).data;
    if (state.status === "completed") break;
    if (state.status === "failed") throw new Error(state.error);
    await new Promise((r) => setTimeout(r, 100));
  }
  await page.goto(`http://localhost:5173/app/trips/${trip.id}`);
  await page
    .getByRole("heading", { name: "A slower weekend in Jaipur" })
    .waitFor();
  await page.getByText("All changes saved", { exact: true }).waitFor();
  await page
    .locator(".leaflet-tile-loaded")
    .first()
    .waitFor({ timeout: 15000 })
    .catch(() => {});
  await page.screenshot({
    path: `docs/screenshots/itinerary-${name}.png`,
    fullPage: true,
  });
  process.stdout.write(
    JSON.stringify({
      name,
      errors,
      overflow: await page.evaluate(
        () => document.documentElement.scrollWidth > innerWidth,
      ),
    }) + "\n",
  );
  await page.request.delete(`http://localhost:5173/api/v1/trips/${trip.id}`);
  await page.close();
}
await browser.close();
