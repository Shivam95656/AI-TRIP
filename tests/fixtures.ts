import { randomUUID } from "node:crypto";
import type { Trip, TripPlan, Activity } from "@tripai/shared";
export const plan: TripPlan = {
  origin: "Mumbai",
  destinations: ["Jaipur"],
  startDate: "2027-02-01",
  endDate: "2027-02-03",
  travellers: 3,
  budgetMinor: 3000000,
  currency: "INR",
  transport: ["Train"],
  accommodation: "Boutique hotel",
  food: ["Vegetarian"],
  interests: ["Culture"],
  travelType: "group",
  accessibility: "Step-free where possible",
  instructions: "A relaxed pace",
};
export const makeTrip = (): Trip => ({
  id: randomUUID(),
  ownerId: randomUUID(),
  title: "Jaipur escape",
  plan: structuredClone(plan),
  itinerary: null,
  status: "draft",
  revision: 0,
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
  role: "owner",
});
export function activity(
  lat: number,
  lng: number,
  time: string,
  fixed = false,
): Activity {
  return {
    id: randomUUID(),
    title: "Test point",
    description: "Synthetic coordinate used only in an algorithm test.",
    startTime: time,
    durationMinutes: 30,
    category: "activities",
    estimatedCostMinor: 0,
    location: "Test fixture",
    coordinates: { lat, lng },
    coordinateSource: "https://example.test/fixture",
    fixed,
    notes: "",
    alternatives: [],
  };
}
