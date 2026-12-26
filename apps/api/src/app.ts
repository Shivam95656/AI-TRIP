import { Redis } from "ioredis";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import rateLimit from "express-rate-limit";
import swaggerUi from "swagger-ui-express";
import { randomUUID } from "node:crypto";
import { resolve, extname } from "node:path";
import { z } from "zod";
import { config, demo } from "./config.ts";
import { asyncRoute, errorHandler, AppError, logger } from "./lib/errors.ts";
import { authenticate } from "./middleware/auth.ts";
import { recommendations } from "./domain/recommendations.ts";
import { geocode, roadRoute, exchange } from "./services/providers.ts";
import { coordinatesSchema } from "@tripai/validation";
import { store, serviceClient, publicItinerary } from "./repositories/store.ts";
import { tripRoutes, hashToken } from "./routes/trips.ts";
import { catalog, personalized } from "./services/catalog.ts";
import { accountRoutes } from "./routes/account.ts";
import { openapi } from "./openapi.ts";
export function createApp() {
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", config.NODE_ENV === "production" ? 1 : false);
  const origins =
    config.NODE_ENV === "production"
      ? [config.WEB_ORIGIN]
      : [config.WEB_ORIGIN, "http://localhost:5173", "http://127.0.0.1:5173"];
  app.use(
    helmet({
      contentSecurityPolicy: config.WEB_STATIC_DIR
        ? {
            directives: {
              "connect-src": [
                "'self'",
                ...(config.SUPABASE_URL
                  ? [
                      new URL(config.SUPABASE_URL).origin,
                      new URL(config.SUPABASE_URL).origin.replace(
                        "https:",
                        "wss:",
                      ),
                    ]
                  : []),
              ],
              "img-src": [
                "'self'",
                "data:",
                "blob:",
                "https://*.tile.openstreetmap.org",
                ...(config.SUPABASE_URL
                  ? [new URL(config.SUPABASE_URL).origin]
                  : []),
              ],
              "worker-src": ["'self'"],
              "object-src": ["'none'"],
              "frame-ancestors": ["'none'"],
            },
          }
        : undefined,
    }),
    cors({ origin: origins, credentials: true }),
    express.json({ limit: "512kb" }),
    cookieParser(config.DEMO_COOKIE_SECRET),
  );
  app.use((req, res, next) => {
    res.locals.requestId = randomUUID();
    res.setHeader("X-Request-Id", res.locals.requestId);
    res.setHeader("Cache-Control", "no-store");
    const start = Date.now();
    res.on("finish", () =>
      logger.info(
        {
          requestId: res.locals.requestId,
          method: req.method,
          status: res.statusCode,
          durationMs: Date.now() - start,
        },
        "request",
      ),
    );
    if (
      !["GET", "HEAD", "OPTIONS"].includes(req.method) &&
      req.headers.origin &&
      !origins.includes(req.headers.origin)
    ) {
      next(new AppError(403, "ORIGIN_REJECTED", "This origin is not allowed."));
      return;
    }
    next();
  });
  app.use(
    "/api",
    rateLimit({
      windowMs: 60000,
      limit: config.NODE_ENV === "production" ? 180 : 10000,
      standardHeaders: "draft-7",
      legacyHeaders: false,
      message: {
        error: {
          code: "RATE_LIMITED",
          message: "Too many requests. Please wait a minute.",
        },
      },
    }),
  );
  app.get("/api/v1/health", (_req, res) =>
    res.json({
      data: {
        status: "ok",
        mode: demo ? "demo" : "production",
        time: new Date().toISOString(),
      },
    }),
  );
  app.get(
    "/api/v1/ready",
    asyncRoute(async (_req, res) => {
      if (demo) {
        res.json({ data: { status: "ready", mode: "demo" } });
        return;
      }
      const redis = new Redis(config.REDIS_URL!, {
        lazyConnect: true,
        connectTimeout: 3000,
        maxRetriesPerRequest: 1,
        retryStrategy: () => null,
      });
      try {
        const [{ error }] = await Promise.all([
          serviceClient()
            .from("feature_flags")
            .select("id")
            .limit(1)
            .abortSignal(AbortSignal.timeout(5000)),
          redis.connect().then(() => redis.ping()),
        ]);
        if (error) throw error;
        res.json({ data: { status: "ready" } });
      } catch {
        throw new AppError(
          503,
          "DEPENDENCIES_UNAVAILABLE",
          "A required service is unavailable.",
        );
      } finally {
        redis.disconnect();
      }
    }),
  );
  app.get("/api/v1/config", (_req, res) =>
    res.json({
      data: {
        demo,
        aiConfigured: demo || !!config.GEMINI_API_KEY,
        weatherConfigured: config.WEATHER_ENABLED === "true",
        mapsSearchConfigured: !!config.GEOAPIFY_API_KEY,
        collaborationConfigured: !demo,
      },
    }),
  );
  app.get("/api/v1/openapi.json", (_req, res) => res.json(openapi));
  app.use("/api/docs", swaggerUi.serve, swaggerUi.setup(openapi));
  app.get(
    "/api/v1/destinations",
    asyncRoute(async (req, res) => {
      const input = z
        .object({
          query: z.string().max(120).optional(),
          region: z.string().max(50).optional(),
          month: z.coerce.number().int().min(1).max(12).optional(),
          dailyBudgetInr: z.coerce.number().positive().optional(),
          interests: z.string().max(500).optional(),
        })
        .parse(req.query);
      res.json({
        data: recommendations({
          ...input,
          catalog: await catalog(),
          interests: input.interests?.split(",").filter(Boolean),
        }),
      });
    }),
  );
  app.get(
    "/api/v1/public/:token",
    asyncRoute(async (req, res) => {
      const hash = hashToken(
        z.string().min(40).max(100).parse(req.params.token),
      );
      if (demo) {
        const link = store.state.shares.find(
          (s) => s.hash === hash && s.expiresAt > new Date().toISOString(),
        );
        const trip =
          link && store.state.trips.find((t) => t.id === link.tripId);
        if (!trip?.itinerary)
          throw new AppError(
            404,
            "NOT_FOUND",
            "This share link has expired or was revoked.",
          );
        res.json({
          data: {
            title: trip.title,
            itinerary: publicItinerary(trip.itinerary),
            currency: trip.plan.currency,
          },
        });
        return;
      }
      const db = serviceClient();
      const { data: link } = await db
        .from("public_share_links")
        .select("trip_id")
        .eq("token_hash", hash)
        .is("revoked_at", null)
        .gt("expires_at", new Date().toISOString())
        .maybeSingle();
      if (!link)
        throw new AppError(
          404,
          "NOT_FOUND",
          "This share link has expired or was revoked.",
        );
      const { data: trip } = await db.rpc("get_trip", { p_id: link.trip_id });
      if (!trip?.itinerary)
        throw new AppError(404, "NOT_FOUND", "Itinerary not found.");
      res.json({
        data: {
          title: trip.title,
          itinerary: publicItinerary(trip.itinerary),
          currency: trip.plan.currency,
        },
      });
    }),
  );
  app.use("/api/v1", authenticate);
  app.get(
    "/api/v1/recommendations",
    asyncRoute(async (req, res) => {
      const input = z
        .object({
          query: z.string().max(120).optional(),
          region: z.string().max(50).optional(),
          month: z.coerce.number().int().min(1).max(12).optional(),
          dailyBudgetInr: z.coerce.number().positive().optional(),
          interests: z.string().max(500).optional(),
        })
        .parse(req.query);
      res.json({
        data: await personalized(res.locals.ctx, {
          ...input,
          interests: input.interests?.split(",").filter(Boolean),
        }),
      });
    }),
  );
  app.use(
    "/api/v1/trips/:id/chat",
    rateLimit({
      windowMs: 60000,
      limit: 12,
      keyGenerator: (_req, res) => res.locals.ctx.user.id,
      standardHeaders: "draft-7",
      legacyHeaders: false,
    }),
  );
  app.use(
    "/api/v1/trips/:id/generate",
    rateLimit({
      windowMs: 3600000,
      limit: 20,
      keyGenerator: (_req, res) => res.locals.ctx.user.id,
      standardHeaders: "draft-7",
      legacyHeaders: false,
    }),
  );
  app.get(
    "/api/v1/places",
    asyncRoute(async (req, res) => {
      const q = z.string().min(2).max(200).parse(req.query.q);
      res.json({ data: await geocode(q) });
    }),
  );
  app.get(
    "/api/v1/nearby",
    asyncRoute(async (req, res) => {
      const point = coordinatesSchema.parse({
        lat: Number(req.query.lat),
        lng: Number(req.query.lng),
      });
      res.json({ data: await geocode("", point) });
    }),
  );
  app.post(
    "/api/v1/routes",
    asyncRoute(async (req, res) => {
      const { points } = z
        .object({ points: z.array(coordinatesSchema).min(2).max(24) })
        .parse(req.body);
      res.json({ data: await roadRoute(points) });
    }),
  );
  app.get(
    "/api/v1/exchange",
    asyncRoute(async (req, res) => {
      const { from, to } = z
        .object({
          from: z.string().regex(/^[A-Z]{3}$/),
          to: z.string().regex(/^[A-Z]{3}$/),
        })
        .parse(req.query);
      res.json({ data: await exchange(from, to) });
    }),
  );
  app.use("/api/v1", tripRoutes(), accountRoutes());
  if (config.WEB_STATIC_DIR) {
    const directory = resolve(config.WEB_STATIC_DIR);
    app.use((req, res, next) => {
      if (req.path === "/api" || req.path.startsWith("/api/")) return next();
      express.static(directory, { dotfiles: "deny", index: false })(
        req,
        res,
        next,
      );
    });
    app.get("*", (req, res, next) => {
      if (
        req.path === "/api" ||
        req.path.startsWith("/api/") ||
        extname(req.path) ||
        req.path.split("/").some((segment) => segment.startsWith(".")) ||
        !req.accepts("html")
      )
        return next();
      res.sendFile(resolve(directory, "index.html"));
    });
  }
  app.use((_req, _res, next) =>
    next(new AppError(404, "NOT_FOUND", "Endpoint not found.")),
  );
  app.use(errorHandler);
  return app;
}
