import { writeFile } from "node:fs/promises";
import { destinations } from "../packages/shared/src/knowledge.ts";
const sql = (value: unknown) =>
  `'${(typeof value === "string" ? value : JSON.stringify(value)).replaceAll("'", "''")}'`;
let output =
  "-- Original project-authored destination summaries: CC0. Images retain the Unsplash license.\n-- No attraction coordinates, prices, opening times or embeddings are fabricated.\nbegin;\n";
for (const [index, d] of destinations.entries()) {
  const id = `40000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`,
    documentId = `50000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`;
  output += `insert into public.destinations(id,slug,name,country,description,tags,best_months,latitude,longitude,source_url,metadata) values('${id}',${sql(d.id)},${sql(d.name)},${sql(d.country)},${sql(d.description)},array[${d.tags.map(sql).join(",")}],array[${d.bestMonths.join(",")}],${d.coordinates.lat},${d.coordinates.lng},${sql(d.source)},${sql({ region: d.region, tagline: d.tagline, image: d.image, highlights: d.highlights, dailyBudgetInr: d.dailyBudgetInr, timezone: d.timezone })}::jsonb) on conflict(slug) do nothing;\n`;
  const body = `${d.name}, ${d.country}. ${d.description}\nIdeas to research: ${d.highlights.join("; ")}. The suggested months ${d.bestMonths.join(", ")} are general editorial seasonality, not a weather forecast. Check the official tourism guide before travelling.\nUse official booking channels and verify opening times, accessibility and dietary requirements directly. Leave buffers between activities and avoid overscheduling arrival days. Prices and availability depend on travel dates. No current prices or ratings are asserted in this document.\nSource reference for further verification: ${d.source}. This summary is original TripAI editorial content released under CC0; the linked tourism site's own content is not copied or relicensed.`;
  output += `insert into public.knowledge_documents(id,title,body,source_url,destination,license) values('${documentId}',${sql(`${d.name} — responsible planning notes`)},${sql(body)},${sql(d.source)},${sql(d.name)},'CC0 — original TripAI editorial text; linked sources retain their own rights') on conflict(id) do nothing;\n`;
  for (const [j, name] of d.highlights.entries())
    output += `insert into public.attractions(id,destination_id,name,description) values('60000000-0000-4000-8000-${String(index * 10 + j + 1).padStart(12, "0")}','${id}',${sql(name)},'Editorial discovery suggestion. Verify access, opening times, location and availability directly.') on conflict(id) do nothing;\n`;
}
for (const [key, description] of [
  ["ai_generation", "Allow new itinerary generation jobs"],
  ["ai_assistant", "Allow trip assistant conversations"],
  ["public_sharing", "Allow trip owners to create revocable public links"],
])
  output += `insert into public.feature_flags(key,enabled,description) values(${sql(key)},true,${sql(description)}) on conflict(key) do nothing;\n`;
output += "commit;\n";
await writeFile("supabase/seed.sql", output);
console.log(
  `Generated ${destinations.length} destinations, ${destinations.length * 3} discovery highlights and ${destinations.length} source-attributed knowledge documents.`,
);
