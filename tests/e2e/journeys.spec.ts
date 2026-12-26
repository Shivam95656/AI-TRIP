import { test, expect, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
const plan = {
  origin: "Mumbai",
  destinations: ["Jaipur"],
  startDate: "2027-02-01",
  endDate: "2027-02-03",
  travellers: 2,
  budgetMinor: 3000000,
  currency: "INR",
  transport: ["Train"],
  accommodation: "Boutique hotel",
  food: ["Vegetarian"],
  interests: ["Culture"],
  travelType: "couple",
  accessibility: "",
  instructions: "",
};
async function prepareTrip(page: Page) {
  await page.request.get("/api/v1/auth/me");
  const response = await page.request.post("/api/v1/trips", {
    data: { title: "Our Jaipur journey", plan },
  });
  expect(response.status()).toBe(201);
  const trip = (await response.json()).data;
  const generation = await page.request.post(
    `/api/v1/trips/${trip.id}/generate`,
    { headers: { "Idempotency-Key": randomUUID() }, data: {} },
  );
  expect(generation.status()).toBe(202);
  const job = (await generation.json()).data;
  await expect
    .poll(async () => {
      const response = await page.request.get(`/api/v1/jobs/${job.id}`);
      return (await response.json()).data.status;
    })
    .toBe("completed");
  return trip;
}
test("landing, search, theme and mobile layout", async ({ page }, testInfo) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: /The world is waiting/ }),
  ).toBeVisible();
  await expect(page.locator("body")).not.toHaveText("");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
  ).toBe(true);
  await page.screenshot({
    path: `test-results/landing-${testInfo.project.name}.png`,
    fullPage: true,
  });
  await page.getByRole("button", { name: "Switch to dark mode" }).click();
  await expect(page.locator("html")).toHaveClass(/dark/);
  await page.getByRole("button", { name: "Switch to light mode" }).click();
  await page
    .getByRole("textbox", { name: "Search destinations" })
    .fill("Jaipur");
  await page.getByRole("button", { name: "Let’s explore" }).click();
  await expect(
    page.getByRole("heading", { name: "Jaipur", exact: true }),
  ).toBeVisible();
  await expect(page.locator(".destination-card")).toHaveCount(1);
  expect(errors).toEqual([]);
});
test("wizard generates a trip, persists edits and supports undo", async ({
  page,
}, testInfo) => {
  await page.goto("/plan");
  await page.getByLabel("Starting from").fill("Mumbai");
  await page.getByLabel("Where would you like to go?").fill("Jaipur");
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Your travel style", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await page.getByLabel("Total trip budget").fill("45000");
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await page.getByRole("button", { name: "Create my itinerary" }).click();
  await expect(page).toHaveURL(/\/app\/trips\/[a-f0-9-]+/, { timeout: 20000 });
  await expect(
    page.getByRole("button", { name: "Day 1", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Add a little discovery" }).click();
  await page.getByLabel("Activity title").fill("A quiet tea break");
  await page.getByLabel("Start time").fill("20:00");
  await page.getByRole("button", { name: "Save activity" }).click();
  await expect(
    page.getByRole("heading", { name: "A quiet tea break" }),
  ).toBeVisible();
  await expect(
    page.getByText("All changes saved", { exact: true }),
  ).toBeVisible();
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "A quiet tea break" }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Delete A quiet tea break", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "A quiet tea break" }),
  ).toHaveCount(0);
  await page.getByRole("button", { name: "Undo edit", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "A quiet tea break" }),
  ).toBeVisible();
  await expect(
    page.getByText("All changes saved", { exact: true }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
  ).toBe(true);
  await page.screenshot({
    path: `test-results/itinerary-${testInfo.project.name}.png`,
    fullPage: true,
  });
});
test("expense management and confirmed assistant proposals", async ({
  page,
}) => {
  const trip = await prepareTrip(page);
  await page.goto(`/app/trips/${trip.id}`);
  await page.getByRole("button", { name: "Budget", exact: true }).click();
  await page.getByRole("button", { name: "Add expense" }).click();
  await page.getByLabel("What was it for?").fill("A lovely lunch");
  await page.getByLabel("Amount", { exact: true }).fill("901.01");
  await page.getByLabel("Who paid?").fill("Alex");
  await page.getByLabel("Split equally between").fill("Alex, Sam, Me");
  await page.getByRole("button", { name: "Save expense", exact: true }).click();
  await expect(page.getByText("A lovely lunch", { exact: true })).toBeVisible();
  await expect(page.locator(".budget-total")).toContainText("901.01");
  await page.getByRole("button", { name: "AI companion", exact: true }).click();
  await page
    .getByRole("button", {
      name: "Suggest a cheaper first activity",
      exact: true,
    })
    .click();
  await expect(
    page.getByRole("button", { name: "Confirm changes" }),
  ).toBeVisible();
  let current = (
    await (await page.request.get(`/api/v1/trips/${trip.id}`)).json()
  ).data;
  expect(current.itinerary.days[0].activities[0].title).not.toBe(
    "A self-guided neighbourhood walk",
  );
  await page.getByRole("button", { name: "Confirm changes" }).click();
  await expect(
    page.getByText("Your approved changes are saved."),
  ).toBeVisible();
  current = (await (await page.request.get(`/api/v1/trips/${trip.id}`)).json())
    .data;
  expect(current.itinerary.days[0].activities[0].title).toBe(
    "A self-guided neighbourhood walk",
  );
});
test("private documents, revocable sharing and exports", async ({
  page,
  browser,
}) => {
  const trip = await prepareTrip(page);
  await page.goto(`/app/trips/${trip.id}`);
  await page.getByRole("button", { name: "Documents", exact: true }).click();
  await page.getByLabel("Upload travel document").setInputFiles({
    name: "ticket.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("%PDF-1.7\nDemonstration ticket"),
  });
  await expect(page.getByText("ticket.pdf", { exact: true })).toBeVisible();
  const other = await browser.newContext();
  const denial = await other.request.get(
    `http://localhost:5173/api/v1/trips/${trip.id}/documents`,
  );
  expect(denial.status()).toBe(404);
  await other.close();
  await page.getByRole("button", { name: "Share", exact: true }).click();
  await page
    .getByRole("button", { name: "Create a public itinerary link" })
    .click();
  const shareUrl = await page.locator(".modal-content .form-note").innerText();
  const shared = await page.request.get(
    `/api/v1/public/${shareUrl.split("/").pop()}`,
  );
  expect(shared.status()).toBe(200);
  await page
    .getByRole("button", { name: "Revoke all public links for this trip" })
    .click();
  await expect(
    page.getByText("All public links for this trip are revoked."),
  ).toBeVisible();
  expect(
    (
      await page.request.get(`/api/v1/public/${shareUrl.split("/").pop()}`)
    ).status(),
  ).toBe(404);
  await page.getByRole("button", { name: "Close dialog" }).click();
  await page.getByRole("button", { name: "Export", exact: true }).click();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download itinerary PDF" }).click();
  expect((await download).suggestedFilename()).toContain(".pdf");
});
test("dashboard, wishlist, settings, admin gate and draft resume", async ({
  page,
}, testInfo) => {
  await page.goto("/discover");
  await page.getByRole("button", { name: "Save Jaipur", exact: true }).click();
  await page.goto("/app/saved");
  await expect(
    page.getByRole("heading", { name: "Jaipur", exact: true }),
  ).toBeVisible();
  await page.goto("/app/settings");
  await page.getByLabel("Your name", { exact: true }).fill("Asha");
  await page.getByRole("button", { name: "Save profile" }).click();
  await expect(page.getByText("Your profile is updated.")).toBeVisible();
  await page.goto("/app");
  await expect(
    page.getByRole("heading", { name: /Hello, Asha/ }),
  ).toBeVisible();
  await page.screenshot({
    path: `test-results/dashboard-${testInfo.project.name}.png`,
    fullPage: true,
  });
  await page.goto("/app/admin");
  await expect(
    page.getByRole("heading", { name: "Administrator access is required" }),
  ).toBeVisible();
  await page.goto("/plan");
  await page.getByLabel("Starting from").fill("Delhi");
  await page.getByLabel("Where would you like to go?").fill("Kyoto");
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page).toHaveURL("/app/trips");
  await page.getByRole("heading", { name: /Kyoto/ }).click();
  await page.getByRole("link", { name: "Continue planning" }).click();
  await expect(page.getByLabel("Starting from")).toHaveValue("Delhi");
  await expect(page.getByLabel("Where would you like to go?")).toHaveValue(
    "Kyoto",
  );
});
