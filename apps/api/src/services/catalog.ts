import { createClient } from "@supabase/supabase-js";
import { destinations, type Destination } from "@tripai/shared";
import { config, demo } from "../config.ts";
import { dbCheck, store, type Context } from "../repositories/store.ts";
import { recommendations } from "../domain/recommendations.ts";
import { embed } from "./rag.ts";
let cached: { items: Destination[]; expires: number } | undefined;
export function clearCatalogCache() {
  cached = undefined;
}
export async function catalog(): Promise<Destination[]> {
  if (demo) return destinations;
  if (cached && cached.expires > Date.now()) return cached.items;
  const db = createClient(config.SUPABASE_URL!, config.SUPABASE_ANON_KEY!, {
    auth: { persistSession: false },
  });
  const { data, error } = await db
    .from("destinations")
    .select("*")
    .eq("published", true)
    .order("name")
    .limit(200);
  dbCheck(error);
  const items = (data || []).map(
    (row) =>
      ({
        ...row.metadata,
        id: row.slug,
        name: row.name,
        country: row.country,
        description: row.description,
        tags: row.tags,
        bestMonths: row.best_months,
        coordinates: { lat: row.latitude, lng: row.longitude },
        source: row.source_url,
      }) as Destination,
  );
  cached = { items, expires: Date.now() + 60000 };
  return items;
}
export async function personalized(
  ctx: Context,
  input: Parameters<typeof recommendations>[0],
) {
  const items = await catalog();
  if (!input.interests?.length) {
    if (demo)
      input = {
        ...input,
        interests:
          (store.state.preferences[ctx.user.id]?.interests as
            string[] | undefined) || [],
      };
    else {
      const { data } = await ctx
        .db!.from("user_preferences")
        .select("interests")
        .eq("user_id", ctx.user.id)
        .single();
      input = { ...input, interests: data?.interests || [] };
    }
  }
  let scores: Record<string, number> = {};
  let semanticAvailable = false;
  if (!demo && config.GEMINI_API_KEY && input.interests?.length) {
    try {
      const vector = await embed(input.interests.join(" "));
      const { data, error } = await ctx.db!.rpc("match_destinations", {
        query_embedding: vector,
        embedding_model: config.EMBEDDING_MODEL,
      });
      dbCheck(error);
      scores = Object.fromEntries(
        (data || []).map((r: { slug: string; similarity: number }) => [
          r.slug,
          Math.max(0, r.similarity),
        ]),
      );
      semanticAvailable = Object.keys(scores).length > 0;
    } catch {
      /* Content, season and budget ranking remains available when semantic retrieval fails. */
    }
  }
  return recommendations({
    ...input,
    catalog: items,
    semanticScores: scores,
  }).map((d) => ({
    ...d,
    semanticAvailable,
    reasons: [
      ...d.reasons,
      ...(scores[d.id] > 0.6
        ? ["Semantically aligned with your travel interests"]
        : []),
    ],
  }));
}
