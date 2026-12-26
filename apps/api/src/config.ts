import dotenv from "dotenv";
import { resolve } from "node:path";
import { z } from "zod";
dotenv.config({
  path: [resolve(process.cwd(), ".env"), resolve(process.cwd(), "../../.env")],
  quiet: true,
});
const schema = z.object({
  NODE_ENV: z
    .enum(["development", "test", "production"])
    .default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  WEB_ORIGIN: z.string().url().default("http://localhost:5173"),
  WEB_STATIC_DIR: z.string().optional(),
  DEMO_MODE: z.enum(["true", "false"]).default("true"),
  DEMO_COOKIE_SECRET: z
    .string()
    .min(32)
    .default("local-development-only-change-this-secret"),
  DEMO_STORAGE_PATH: z.string().default(".data/demo.json"),
  SUPABASE_URL: z.string().optional(),
  SUPABASE_ANON_KEY: z.string().optional(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().optional(),
  GEMINI_API_KEY: z.string().optional(),
  GEMINI_MODEL: z.string().default("gemini-3.5-flash-lite"),
  EMBEDDING_MODEL: z.string().default("gemini-embedding-001"),
  EMBEDDING_DIMENSIONS: z.coerce
    .number()
    .refine((n) => n === 768, "Database migration uses 768 dimensions")
    .default(768),
  WEATHER_ENABLED: z.enum(["true", "false"]).default("false"),
  EXCHANGE_ENABLED: z.enum(["true", "false"]).default("false"),
  GEOAPIFY_API_KEY: z.string().optional(),
  OPENROUTESERVICE_API_KEY: z.string().optional(),
  REDIS_URL: z.string().optional(),
  EMAIL_API_KEY: z.string().optional(),
  EMAIL_FROM: z.string().optional(),
  ERROR_WEBHOOK_URL: z.string().optional(),
  GEMINI_INPUT_USD_PER_MILLION: z.coerce.number().nonnegative().default(0),
  GEMINI_OUTPUT_USD_PER_MILLION: z.coerce.number().nonnegative().default(0),
});
export const config = schema.parse(process.env);
if (config.NODE_ENV === "production" && config.DEMO_MODE === "true")
  throw new Error("Demo mode cannot run in production");
if (
  config.DEMO_MODE === "false" &&
  (!config.SUPABASE_URL || !config.SUPABASE_ANON_KEY)
)
  throw new Error("Supabase URL and anon key are required outside demo mode");
export const demo = config.DEMO_MODE === "true";

if (
  config.NODE_ENV === "production" &&
  (!config.SUPABASE_SERVICE_ROLE_KEY ||
    !config.REDIS_URL ||
    !config.GEMINI_API_KEY)
)
  throw new Error(
    "Production requires service-role, Gemini and Redis credentials.",
  );
if (
  config.NODE_ENV === "production" &&
  !config.WEB_ORIGIN.startsWith("https://")
)
  throw new Error("Production WEB_ORIGIN must use HTTPS.");
