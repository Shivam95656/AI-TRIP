import dotenv from "dotenv";
import { Redis } from "ioredis";

dotenv.config({ quiet: true });
const env = process.env;
let failures = 0;
function report(name, ok, detail = "") {
  if (!ok) failures++;
  console.log(
    `${ok ? "PASS" : "NEEDED"} ${name}${detail ? `: ${detail}` : ""}`,
  );
}
async function request(url, headers) {
  try {
    return await fetch(url, { headers, signal: AbortSignal.timeout(15000) });
  } catch {
    return undefined;
  }
}
if (!env.SUPABASE_URL || !env.SUPABASE_ANON_KEY) {
  report("Supabase", false, "Set SUPABASE_URL and SUPABASE_ANON_KEY");
} else {
  const auth = await request(`${env.SUPABASE_URL}/auth/v1/settings`, {
    apikey: env.SUPABASE_ANON_KEY,
  });
  report("Supabase authentication", !!auth?.ok);
  report(
    "Browser Supabase settings",
    env.VITE_SUPABASE_URL === env.SUPABASE_URL &&
      env.VITE_SUPABASE_ANON_KEY === env.SUPABASE_ANON_KEY,
  );
  if (!env.SUPABASE_SERVICE_ROLE_KEY) {
    report("Database", false, "Set SUPABASE_SERVICE_ROLE_KEY");
  } else {
    for (const table of [
      "profiles",
      "destinations",
      "trips",
      "ai_generation_jobs",
      "knowledge_documents",
      "feature_flags",
    ]) {
      const key = env.SUPABASE_SERVICE_ROLE_KEY;
      const result = await request(
        `${env.SUPABASE_URL}/rest/v1/${table}?select=*&limit=0`,
        {
          apikey: key,
          ...(key.startsWith("eyJ") ? { Authorization: `Bearer ${key}` } : {}),
        },
      );
      report(
        `Database table ${table}`,
        !!result?.ok,
        result?.ok ? "" : "Apply migrations and check service-role access",
      );
    }
  }
}
if (!env.GEMINI_API_KEY) {
  report("Gemini", false, "Set GEMINI_API_KEY");
} else {
  // Lists model metadata only; does not generate content or embeddings.
  const result = await request(
    "https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000",
    {
      "x-goog-api-key": env.GEMINI_API_KEY,
    },
  );
  report("Gemini key accepted", !!result?.ok);
  if (result?.ok) {
    const body = await result.json();
    for (const model of [
      env.GEMINI_MODEL || "gemini-3.5-flash-lite",
      env.EMBEDDING_MODEL || "gemini-embedding-001",
    ]) {
      report(
        `Configured model ${model}`,
        body.models?.some((entry) => entry.name === `models/${model}`),
      );
    }
  }
}
if (!env.REDIS_URL) {
  report("Redis", false, "Set REDIS_URL to a Redis protocol connection URL");
} else {
  let redis;
  try {
    const url = new URL(env.REDIS_URL);
    if (!["redis:", "rediss:"].includes(url.protocol))
      throw new Error("Invalid protocol");
    redis = new Redis(env.REDIS_URL, {
      lazyConnect: true,
      connectTimeout: 8000,
      commandTimeout: 8000,
      retryStrategy: () => null,
      maxRetriesPerRequest: 0,
    });
    redis.on("error", () => {});
    await redis.connect();
    report("Redis connection", (await redis.ping()) === "PONG");
    const info = await redis.info("memory");
    report(
      "Redis eviction policy",
      /maxmemory_policy:noeviction/.test(info),
      "BullMQ requires noeviction",
    );
  } catch {
    report(
      "Redis connection",
      false,
      "Check the connection URL, TLS, and server availability",
    );
  } finally {
    redis?.disconnect();
  }
}
console.log(
  `Mode: ${env.DEMO_MODE === "false" ? "Supabase" : "demo"}. No content generation performed.`,
);
if (failures) {
  console.log(
    `${failures} setup checks need attention. Live mode has not been enabled.`,
  );
  process.exitCode = 1;
} else {
  console.log(
    "Connection checks passed. Set DEMO_MODE=false and restart the API, web app, and worker. This is not an end-to-end generation test.",
  );
}
