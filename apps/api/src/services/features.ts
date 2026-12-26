import { demo } from "../config.ts";
import { AppError } from "../lib/errors.ts";
import { dbCheck, type Context } from "../repositories/store.ts";
export async function requireFeature(ctx: Context, key: string) {
  if (demo) return;
  const { data, error } = await ctx
    .db!.from("feature_flags")
    .select("enabled")
    .eq("key", key)
    .maybeSingle();
  dbCheck(error);
  if (data && !data.enabled)
    throw new AppError(
      503,
      "FEATURE_DISABLED",
      "This feature is temporarily paused by the administrator.",
    );
}
