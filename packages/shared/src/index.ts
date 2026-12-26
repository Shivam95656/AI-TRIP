export type Currency =
  "INR" | "USD" | "EUR" | "GBP" | "JPY" | "SGD" | "AED" | "THB";
export type Category =
  "stay" | "food" | "transport" | "activities" | "shopping" | "other";
export type Role = "owner" | "editor" | "viewer";
export interface Coordinates {
  lat: number;
  lng: number;
}
export interface Destination {
  id: string;
  name: string;
  country: string;
  region: string;
  tagline: string;
  description: string;
  image: string;
  tags: string[];
  bestMonths: number[];
  dailyBudgetInr: number;
  coordinates: Coordinates;
  source: string;
  highlights: string[];
  timezone: string;
}
export interface TripPlan {
  origin: string;
  destinations: string[];
  startDate: string;
  endDate: string;
  travellers: number;
  budgetMinor: number;
  currency: Currency;
  transport: string[];
  accommodation: string;
  food: string[];
  interests: string[];
  travelType: string;
  accessibility: string;
  instructions: string;
}
export interface Activity {
  id: string;
  title: string;
  description: string;
  startTime: string;
  durationMinutes: number;
  category: Category;
  estimatedCostMinor: number;
  location: string;
  coordinates?: Coordinates;
  coordinateSource?: string;
  fixed: boolean;
  notes: string;
  alternatives: string[];
  openingHours?: {
    open: string;
    close: string;
    source: string;
    verifiedAt: string;
  };
}
export interface TripDay {
  id: string;
  date: string;
  title: string;
  activities: Activity[];
}
export interface Itinerary {
  overview: string;
  days: TripDay[];
  tips: string[];
  packing: string[];
  sources: { title: string; url: string }[];
  budget: { category: Category; amountMinor: number }[];
  notices: string[];
}
export interface Trip {
  id: string;
  ownerId: string;
  title: string;
  plan: TripPlan;
  itinerary: Itinerary | null;
  status: "draft" | "planned" | "active" | "completed";
  revision: number;
  createdAt: string;
  updatedAt: string;
  role: Role;
}
export interface Expense {
  id: string;
  tripId: string;
  title: string;
  amountMinor: number;
  currency: Currency;
  category: Category;
  date: string;
  paidBy: string;
  participants: string[];
  receiptId?: string;
  createdAt: string;
}
export interface TripComment {
  id: string;
  tripId: string;
  userId: string;
  author: string;
  body: string;
  createdAt: string;
}
export interface Notification {
  id: string;
  userId: string;
  title: string;
  body: string;
  read: boolean;
  createdAt: string;
  tripId?: string;
}
export interface DocumentRecord {
  id: string;
  tripId: string;
  name: string;
  mime: string;
  size: number;
  path: string;
  createdAt: string;
}
export interface GenerationJob {
  idempotencyKey?: string;
  id: string;
  tripId: string;
  userId: string;
  status: "queued" | "running" | "completed" | "failed" | "cancelled";
  progress: number;
  stage: string;
  error?: string;
  createdAt: string;
}
export interface User {
  id: string;
  email: string;
  name: string;
  role: "traveller" | "administrator";
  avatarUrl?: string;
}
export interface Version {
  id: string;
  tripId: string;
  revision: number;
  itinerary: Itinerary;
  createdAt: string;
}
export interface AssistantResult {
  text: string;
  proposal?: {
    summary: string;
    itinerary: Itinerary;
    baseRevision: number;
    plan?: TripPlan;
  };
  sources?: { title: string; url: string }[];
}
export const currencies: Currency[] = [
  "INR",
  "USD",
  "EUR",
  "GBP",
  "JPY",
  "SGD",
  "AED",
  "THB",
];
export const categories: Category[] = [
  "stay",
  "food",
  "transport",
  "activities",
  "shopping",
  "other",
];
export const currencyDigits = (currency: Currency) =>
  currency === "JPY" ? 0 : 2;
export const formatMoney = (minor: number, currency: Currency = "INR") =>
  new Intl.NumberFormat("en", {
    style: "currency",
    currency,
    maximumFractionDigits: currencyDigits(currency),
  }).format(minor / 10 ** currencyDigits(currency));
export const tripDates = (start: string, end: string): string[] => {
  const dates: string[] = [];
  for (
    let time = Date.parse(`${start}T12:00:00Z`);
    time <= Date.parse(`${end}T12:00:00Z`) && dates.length < 31;
    time += 86400000
  )
    dates.push(new Date(time).toISOString().slice(0, 10));
  return dates;
};
export { destinations } from "./knowledge.ts";
