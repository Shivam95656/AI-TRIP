import { z } from "zod";
export const uuid = z.string().uuid();
export const text = (max = 500) => z.string().trim().max(max);
export const date = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((s) => {
    const d = new Date(`${s}T00:00:00Z`);
    return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
  }, "Enter a valid calendar date");
export const currencySchema = z.enum([
  "INR",
  "USD",
  "EUR",
  "GBP",
  "JPY",
  "SGD",
  "AED",
  "THB",
]);
export const categorySchema = z.enum([
  "stay",
  "food",
  "transport",
  "activities",
  "shopping",
  "other",
]);
export const coordinatesSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
});
export const planSchema = z
  .object({
    origin: text(120).min(1),
    destinations: z.array(text(120).min(1)).min(1).max(6),
    startDate: date,
    endDate: date,
    travellers: z.number().int().min(1).max(30),
    budgetMinor: z.number().int().min(1).max(1_000_000_000_000),
    currency: currencySchema,
    transport: z.array(text(40)).max(10),
    accommodation: text(80),
    food: z.array(text(80)).max(10),
    interests: z.array(text(80)).max(15),
    travelType: z.enum([
      "solo",
      "couple",
      "family",
      "group",
      "business",
      "international",
      "multi-city",
    ]),
    accessibility: text(1000),
    instructions: text(2000),
  })
  .refine(
    (p) =>
      p.endDate >= p.startDate &&
      (Date.parse(p.endDate) - Date.parse(p.startDate)) / 86400000 < 31,
    {
      message: "Choose a trip of 1–31 days with return after departure",
      path: ["endDate"],
    },
  );
export const timeSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
export const activitySchema = z.object({
  id: uuid,
  title: text(180).min(1),
  description: text(2000),
  startTime: timeSchema,
  durationMinutes: z.number().int().min(5).max(1440),
  category: categorySchema,
  estimatedCostMinor: z.number().int().min(0).max(1_000_000_000),
  location: text(300),
  coordinates: coordinatesSchema.optional(),
  coordinateSource: z.string().url().max(1000).optional(),
  fixed: z.boolean(),
  notes: text(3000),
  alternatives: z.array(text(300)).max(8),
  openingHours: z
    .object({
      open: timeSchema,
      close: timeSchema,
      source: z.string().url(),
      verifiedAt: z.string().datetime(),
    })
    .optional(),
});
export const daySchema = z.object({
  id: uuid,
  date,
  title: text(180),
  activities: z.array(activitySchema).max(24),
});
export const itinerarySchema = z.object({
  overview: text(5000),
  days: z.array(daySchema).min(1).max(31),
  tips: z.array(text(700)).max(30),
  packing: z.array(text(200)).max(40),
  sources: z
    .array(z.object({ title: text(200), url: z.string().url().max(1000) }))
    .max(30),
  budget: z
    .array(
      z.object({
        category: categorySchema,
        amountMinor: z.number().int().min(0).max(1_000_000_000_000),
      }),
    )
    .max(6),
  notices: z.array(text(1000)).max(20),
});
export const tripCreateSchema = z.object({
  title: text(180).min(1),
  plan: planSchema,
});
export const tripUpdateSchema = z.object({
  revision: z.number().int().nonnegative(),
  itinerary: itinerarySchema.optional(),
  title: text(180).min(1).optional(),
  status: z.enum(["draft", "planned", "active", "completed"]).optional(),
  plan: planSchema.optional(),
});
export const expenseSchema = z.object({
  title: text(180).min(1),
  amountMinor: z.number().int().positive().max(1_000_000_000_000),
  currency: currencySchema,
  category: categorySchema,
  date,
  paidBy: text(80).min(1),
  participants: z
    .array(text(80).min(1))
    .min(1)
    .max(30)
    .refine((a) => new Set(a).size === a.length, "Participants must be unique"),
  receiptId: uuid.optional(),
});
export const chatSchema = z.object({ message: text(3000).min(1) });
export const invitationSchema = z.object({
  email: z.string().email().max(254),
  role: z.enum(["editor", "viewer"]),
});
export const ingestionSchema = z.object({
  title: text(200).min(1),
  body: text(100000).min(30),
  sourceUrl: z
    .string()
    .url()
    .max(1000)
    .refine((s) => new URL(s).protocol === "https:", "HTTPS source required"),
  destination: text(120).min(1),
  license: text(120).min(1),
});
export const assistantSchema = z.object({
  text: text(12000).min(1),
  action: z.enum(["answer", "propose_itinerary"]),
  plan: planSchema.optional(),
  summary: text(500).optional(),
  itinerary: itinerarySchema.optional(),
});
