import type { Activity, Coordinates, Itinerary } from "@tripai/shared";
export const minutes = (time: string) =>
  Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
export function haversine(a: Coordinates, b: Coordinates) {
  const rad = (n: number) => (n * Math.PI) / 180;
  const x =
    Math.sin(rad(b.lat - a.lat) / 2) ** 2 +
    Math.cos(rad(a.lat)) *
      Math.cos(rad(b.lat)) *
      Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(x), Math.sqrt(Math.max(0, 1 - x)));
}
export const routeDistance = (points: Coordinates[]) =>
  points.slice(1).reduce((sum, p, i) => sum + haversine(points[i], p), 0);
function distance(activities: Activity[]) {
  return routeDistance(activities.map((a) => a.coordinates!));
}
function canSchedule(activities: Activity[], slots: Activity[]) {
  return activities.every((a, i) => {
    const start = minutes(slots[i].startTime),
      end = start + a.durationMinutes;
    return (
      end <= 1440 &&
      (i === slots.length - 1 || end <= minutes(slots[i + 1].startTime)) &&
      (!a.openingHours ||
        (start >= minutes(a.openingHours.open) &&
          end <= minutes(a.openingHours.close)))
    );
  });
}
export function optimizeRoute(activities: Activity[]) {
  if (activities.some((a) => !a.coordinates || !a.coordinateSource))
    throw new Error(
      "Every activity needs sourced coordinates before optimization",
    );
  const original = [...activities].sort((a, b) =>
    a.startTime.localeCompare(b.startTime),
  );
  let result = [...original];
  // Keep the first stop and all fixed stops in their original time slots. Optimize each free segment.
  for (let start = 1; start < result.length; start++) {
    if (result[start].fixed) continue;
    let end = start;
    while (end < result.length && !result[end].fixed) end++;
    const pool = result.slice(start, end),
      ordered: Activity[] = [];
    let current = result[start - 1];
    while (pool.length) {
      pool.sort(
        (a, b) =>
          haversine(current.coordinates!, a.coordinates!) -
          haversine(current.coordinates!, b.coordinates!),
      );
      current = pool.shift()!;
      ordered.push(current);
    }
    const candidate = [
      ...result.slice(0, start),
      ...ordered,
      ...result.slice(end),
    ];
    if (
      distance(candidate) < distance(result) &&
      canSchedule(candidate, original)
    )
      result = candidate;
    start = end - 1;
  }
  let improved = true,
    passes = 0;
  while (improved && passes++ < 50) {
    improved = false;
    for (let i = 1; i < result.length - 1; i++)
      for (let j = i + 1; j < result.length; j++) {
        if (result.slice(i, j + 1).some((a) => a.fixed)) continue;
        const candidate = [
          ...result.slice(0, i),
          ...result.slice(i, j + 1).reverse(),
          ...result.slice(j + 1),
        ];
        if (
          distance(candidate) + 0.000001 < distance(result) &&
          canSchedule(candidate, original)
        ) {
          result = candidate;
          improved = true;
        }
      }
  }
  result = result.map((a, i) => ({ ...a, startTime: original[i].startTime }));
  return {
    activities: result,
    originalKm: distance(original),
    optimizedKm: distance(result),
    savedKm: distance(original) - distance(result),
    basis:
      "Straight-line Haversine estimate; excludes road geometry and travel time.",
    travelTimeMinutes: null,
  };
}
export function itineraryWarnings(itinerary: Itinerary, budgetMinor: number) {
  const warnings: string[] = [];
  for (const day of itinerary.days) {
    const activities = [...day.activities].sort((a, b) =>
      a.startTime.localeCompare(b.startTime),
    );
    activities.forEach((a, i) => {
      const end = minutes(a.startTime) + a.durationMinutes;
      if (end > 1440)
        warnings.push(`${day.date}: ${a.title} runs past midnight.`);
      if (
        i < activities.length - 1 &&
        end > minutes(activities[i + 1].startTime)
      )
        warnings.push(
          `${day.date}: ${a.title} overlaps ${activities[i + 1].title}.`,
        );
      if (
        a.openingHours &&
        (minutes(a.startTime) < minutes(a.openingHours.open) ||
          end > minutes(a.openingHours.close))
      )
        warnings.push(`${a.title} falls outside its supplied opening hours.`);
      const next = activities[i + 1];
      if (
        next?.coordinates &&
        a.coordinates &&
        haversine(a.coordinates, next.coordinates) > 30 &&
        minutes(next.startTime) - end < 60
      )
        warnings.push(`${a.title}: allow more time to reach the next stop.`);
    });
    if (activities.reduce((n, a) => n + a.durationMinutes, 0) > 600)
      warnings.push(
        `${day.date}: more than ten hours of activities; consider a slower pace.`,
      );
  }
  const total = itinerary.days
    .flatMap((d) => d.activities)
    .reduce((n, a) => n + a.estimatedCostMinor, 0);
  if (total > budgetMinor)
    warnings.push("Estimated activity costs exceed your trip budget.");
  return warnings;
}
