import { destinations, type Destination } from "@tripai/shared";
export function recommendations({
  interests = [],
  month = new Date().getUTCMonth() + 1,
  dailyBudgetInr = 10000,
  region,
  query = "",
  semanticScores = {},
  catalog = destinations,
}: {
  interests?: string[];
  month?: number;
  dailyBudgetInr?: number;
  region?: string;
  query?: string;
  semanticScores?: Record<string, number>;
  catalog?: Destination[];
}) {
  return catalog
    .filter(
      (d) =>
        (!region || region === "All" || d.region === region) &&
        `${d.name} ${d.country} ${d.tags.join(" ")}`
          .toLowerCase()
          .includes(query.toLowerCase()),
    )
    .map((destination) => {
      const matched = destination.tags.filter((t) =>
        interests.some((i) => i.toLowerCase() === t.toLowerCase()),
      );
      const seasonal = destination.bestMonths.includes(month),
        affordable = destination.dailyBudgetInr <= dailyBudgetInr;
      const content = interests.length
        ? matched.length / interests.length
        : 0.5;
      const score =
        content * 0.45 +
        (seasonal ? 0.2 : 0) +
        (affordable
          ? 0.2
          : Math.max(0, (0.2 * dailyBudgetInr) / destination.dailyBudgetInr)) +
        (semanticScores[destination.id] || 0) * 0.15;
      return {
        ...destination,
        score,
        reasons: [
          ...(matched.length
            ? [`Matches your interest in ${matched.join(", ").toLowerCase()}`]
            : ["A place to explore beyond your usual favourites"]),
          ...(seasonal
            ? ["Within its editorial recommended travel season"]
            : []),
          ...(affordable ? ["Fits your indicative daily budget"] : []),
        ],
        pricingNotice:
          "Editorial budget estimate per person; confirm current prices.",
      };
    })
    .sort((a, b) => b.score - a.score);
}
export const findDestination = (name: string): Destination | undefined =>
  destinations.find(
    (d) =>
      d.id === name.toLowerCase() ||
      d.name.toLowerCase() === name.toLowerCase(),
  );
