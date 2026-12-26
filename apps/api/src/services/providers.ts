import { z } from "zod";
import type { Coordinates } from "@tripai/shared";
import { config } from "../config.ts";
import { AppError } from "../lib/errors.ts";
const cache = new Map<string, { value: unknown; expires: number }>();
export const providerHealth = new Map<
  string,
  { lastSuccess?: string; lastFailure?: string; failures: number }
>();
const allowedHosts = new Set([
  "generativelanguage.googleapis.com",
  "api.open-meteo.com",
  "api.geoapify.com",
  "api.openrouteservice.org",
  "api.frankfurter.dev",
  "api.resend.com",
]);
export async function fetchProvider<T>(
  name: string,
  url: URL,
  options: RequestInit = {},
  ttl = 0,
  schema?: z.ZodType<T>,
): Promise<T> {
  if (url.protocol !== "https:" || !allowedHosts.has(url.hostname))
    throw new AppError(400, "INVALID_PROVIDER", "Provider URL is not allowed.");
  const key = `${name}:${url.href}:${options.body || ""}`;
  const hit = cache.get(key);
  if (hit && hit.expires > Date.now()) return hit.value as T;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const response = await fetch(url, {
        ...options,
        redirect: "error",
        signal: options.signal
          ? AbortSignal.any([options.signal, AbortSignal.timeout(45000)])
          : AbortSignal.timeout(10000),
      });
      if (!response.ok) {
        if (response.status === 429 || response.status >= 500)
          throw new Error("Provider temporarily unavailable");
        throw new AppError(
          502,
          "PROVIDER_REJECTED",
          `${name} rejected this request. Check provider configuration.`,
        );
      }
      const json = await response.json();
      const result = schema ? schema.parse(json) : (json as T);
      if (ttl > 0) {
        if (cache.size >= 300) cache.delete(cache.keys().next().value!);
        cache.set(key, { value: result, expires: Date.now() + ttl });
      }
      providerHealth.set(name, {
        lastSuccess: new Date().toISOString(),
        failures: 0,
      });
      return result;
    } catch (error) {
      if (options.signal?.aborted) throw error;
      if (error instanceof AppError || attempt === 2) {
        const old = providerHealth.get(name);
        providerHealth.set(name, {
          ...old,
          lastFailure: new Date().toISOString(),
          failures: (old?.failures || 0) + 1,
        });
        throw error instanceof AppError
          ? error
          : new AppError(
              503,
              "PROVIDER_UNAVAILABLE",
              `${name} is temporarily unavailable.`,
            );
      }
      await new Promise((r) => setTimeout(r, 250 * 2 ** attempt));
    }
  }
  throw new AppError(503, "PROVIDER_UNAVAILABLE", "Provider unavailable");
}
const weatherSchema = z.object({
  daily: z.object({
    time: z.array(z.string()),
    temperature_2m_max: z.array(z.number()),
    temperature_2m_min: z.array(z.number()),
    precipitation_probability_max: z.array(z.number().nullable()),
    weather_code: z.array(z.number()),
  }),
  timezone: z.string(),
});
export async function weather(point: Coordinates, startDate?: string) {
  if (config.WEATHER_ENABLED !== "true")
    return { available: false, reason: "Weather provider is not enabled." };
  const url = new URL("https://api.open-meteo.com/v1/forecast");
  url.search = new URLSearchParams({
    latitude: String(point.lat),
    longitude: String(point.lng),
    daily:
      "temperature_2m_max,temperature_2m_min,precipitation_probability_max,weather_code",
    timezone: "auto",
    forecast_days: "16",
  }).toString();
  const data = await fetchProvider(
    "weather",
    url,
    {},
    30 * 60 * 1000,
    weatherSchema,
  );
  const days = data.daily.time.map((date, i) => ({
    date,
    high: data.daily.temperature_2m_max[i],
    low: data.daily.temperature_2m_min[i],
    rainProbability: data.daily.precipitation_probability_max[i],
    code: data.daily.weather_code[i],
  }));
  return {
    available: true,
    days,
    source: "https://open-meteo.com/",
    fetchedAt: new Date().toISOString(),
    timezone: data.timezone,
    outsideForecastWindow:
      !!startDate && !days.some((d) => d.date === startDate),
    notice: "Forecasts are only supplied for the displayed dates.",
    alternatives: days.some((d) => (d.rainProbability || 0) > 60)
      ? ["Consider museums, cooking workshops or covered markets on wet days."]
      : [],
  };
}
const featureSchema = z.object({
  features: z.array(
    z.object({
      properties: z.object({
        formatted: z.string().optional(),
        name: z.string().optional(),
        lat: z.number(),
        lon: z.number(),
        place_id: z.string().optional(),
      }),
    }),
  ),
});
export async function geocode(query: string, nearby?: Coordinates) {
  if (!config.GEOAPIFY_API_KEY)
    return {
      available: false,
      results: [],
      reason: "Location search needs a Geoapify API key.",
    };
  const url = new URL(
    nearby
      ? "https://api.geoapify.com/v2/places"
      : "https://api.geoapify.com/v1/geocode/search",
  );
  url.search = new URLSearchParams(
    nearby
      ? {
          categories: "tourism.sights",
          filter: `circle:${nearby.lng},${nearby.lat},5000`,
          limit: "20",
          apiKey: config.GEOAPIFY_API_KEY,
        }
      : { text: query, limit: "8", apiKey: config.GEOAPIFY_API_KEY },
  ).toString();
  const data = await fetchProvider(
    "geocoding",
    url,
    {},
    86400000,
    featureSchema,
  );
  return {
    available: true,
    results: data.features.map((f) => ({
      name: f.properties.name || f.properties.formatted || query,
      coordinates: { lat: f.properties.lat, lng: f.properties.lon },
      source: "https://www.geoapify.com/",
      attribution: "Powered by Geoapify | © OpenStreetMap contributors",
    })),
  };
}
export async function roadRoute(points: Coordinates[]) {
  if (!config.OPENROUTESERVICE_API_KEY)
    return {
      available: false as const,
      reason:
        "Road routing is not configured. Map lines are straight-line guides.",
    };
  const data = await fetchProvider(
    "routing",
    new URL(
      "https://api.openrouteservice.org/v2/directions/driving-car/geojson",
    ),
    {
      method: "POST",
      headers: {
        Authorization: config.OPENROUTESERVICE_API_KEY,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ coordinates: points.map((p) => [p.lng, p.lat]) }),
    },
    3600000,
    z.object({
      features: z
        .array(
          z.object({
            geometry: z.object({
              type: z.literal("LineString"),
              coordinates: z.array(z.array(z.number())),
            }),
            properties: z.object({
              summary: z.object({ distance: z.number(), duration: z.number() }),
            }),
          }),
        )
        .min(1),
    }),
  );
  const summary = data.features[0].properties.summary;
  return {
    available: true as const,
    data,
    kilometres: summary.distance / 1000,
    minutes: summary.duration / 60,
    source: "https://openrouteservice.org/",
    fetchedAt: new Date().toISOString(),
  };
}
export async function exchange(from: string, to: string) {
  if (config.EXCHANGE_ENABLED !== "true")
    return {
      available: false,
      reason:
        "Currency exchange is not enabled. Totals remain separated by currency.",
    };
  const url = new URL("https://api.frankfurter.dev/v1/latest");
  url.search = new URLSearchParams({ base: from, symbols: to }).toString();
  const data = await fetchProvider(
    "exchange",
    url,
    {},
    3600000,
    z.object({ date: z.string(), rates: z.record(z.string(), z.number()) }),
  );
  return {
    available: true,
    rate: data.rates[to],
    date: data.date,
    source: "https://frankfurter.dev/",
  };
}
export function discoveryLinks(
  destination: string,
  origin: string,
  start: string,
  end: string,
) {
  return {
    verifiedAvailability: false,
    notice:
      "External search links. Check price, availability and terms with the provider.",
    hotels: `https://www.booking.com/searchresults.html?${new URLSearchParams({ ss: destination, checkin: start, checkout: end })}`,
    flights: `https://www.google.com/travel/flights?q=${encodeURIComponent(`Flights from ${origin} to ${destination} on ${start}`)}`,
    restaurants: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`restaurants in ${destination}`)}`,
  };
}
