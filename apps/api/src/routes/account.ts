import { Router } from "express";
import { z } from "zod";
import multer from "multer";
import { randomUUID } from "node:crypto";
import { text, ingestionSchema, uuid } from "@tripai/validation";
import { demo, config } from "../config.ts";
import { asyncRoute, AppError } from "../lib/errors.ts";
import { requireAdmin } from "../middleware/auth.ts";
import {
  store,
  serviceClient,
  TripRepository,
  dbCheck,
  type Context,
} from "../repositories/store.ts";
import { ingest } from "../services/rag.ts";
import {
  validateFile,
  listDocuments,
  deleteDocument,
} from "../services/documents.ts";
import { manageUser, userAction } from "../services/admin.ts";
import { clearCatalogCache } from "../services/catalog.ts";
import { providerHealth } from "../services/providers.ts";
const ctx = (res: { locals: Record<string, unknown> }) =>
  res.locals.ctx as Context;
const ok = (res: { json: (x: unknown) => unknown }, data: unknown) =>
  res.json({ data });
export function accountRoutes() {
  const r = Router();
  r.get(
    "/auth/me",
    asyncRoute(async (_req, res) => ok(res, { user: ctx(res).user, demo })),
  );
  r.patch(
    "/auth/profile",
    asyncRoute(async (req, res) => {
      const { name } = z.object({ name: text(100).min(1) }).parse(req.body),
        c = ctx(res);
      if (demo) {
        store.state.users.find((u) => u.id === c.user.id)!.name = name;
        await store.persist();
      } else {
        const { error } = await c
          .db!.from("profiles")
          .update({ display_name: name })
          .eq("id", c.user.id);
        dbCheck(error);
      }
      ok(res, { ...c.user, name });
    }),
  );
  r.post(
    "/auth/avatar",
    multer({
      storage: multer.memoryStorage(),
      limits: { fileSize: 2 * 1024 * 1024, files: 1 },
    }).single("file"),
    asyncRoute(async (req, res) => {
      if (demo)
        throw new AppError(
          503,
          "DEMO_LIMITATION",
          "Profile photo storage requires a Supabase account.",
        );
      if (!req.file || !["image/jpeg", "image/png"].includes(req.file.mimetype))
        throw new AppError(422, "INVALID_FILE", "Choose a JPEG or PNG image.");
      validateFile(req.file);
      const c = ctx(res),
        path = `${c.user.id}/${randomUUID()}.${req.file.mimetype === "image/png" ? "png" : "jpg"}`;
      const { data: old } = await c
        .db!.from("profiles")
        .select("avatar_path")
        .eq("id", c.user.id)
        .single();
      const { error } = await c
        .db!.storage.from("avatars")
        .upload(path, req.file.buffer, { contentType: req.file.mimetype });
      dbCheck(error);
      const { error: saveError } = await c
        .db!.from("profiles")
        .update({ avatar_path: path })
        .eq("id", c.user.id);
      dbCheck(saveError);
      if (old?.avatar_path)
        await c.db!.storage.from("avatars").remove([old.avatar_path]);
      const { data } = await c
        .db!.storage.from("avatars")
        .createSignedUrl(path, 300);
      ok(res, { url: data?.signedUrl });
    }),
  );
  r.delete(
    "/auth/account",
    asyncRoute(async (req, res) => {
      z.object({ confirmation: z.literal("DELETE") }).parse(req.body);
      const c = ctx(res),
        repo = new TripRepository(c);
      if (!demo) serviceClient();
      for (const trip of await repo.list()) {
        if (trip.ownerId !== c.user.id) continue;
        for (const d of await listDocuments(c, trip.id))
          await deleteDocument(c, trip.id, d.id);
        await repo.delete(trip.id);
      }
      if (demo) {
        store.state.users = store.state.users.filter((u) => u.id !== c.user.id);
        store.state.notifications = store.state.notifications.filter(
          (n) => n.userId !== c.user.id,
        );
        delete store.state.saved[c.user.id];
        delete store.state.preferences[c.user.id];
        await store.persist();
        res.clearCookie("tripai_demo", { path: "/api" });
      } else {
        const admin = serviceClient();
        const { data: docs } = await admin
          .from("travel_documents")
          .select("path")
          .eq("owner_id", c.user.id);
        if (docs?.length)
          await admin.storage
            .from("travel-documents")
            .remove(docs.map((d) => d.path));
        const { data: profile } = await c
          .db!.from("profiles")
          .select("avatar_path")
          .eq("id", c.user.id)
          .single();
        if (profile?.avatar_path)
          await c.db!.storage.from("avatars").remove([profile.avatar_path]);
        const { error } = await admin.auth.admin.deleteUser(c.user.id);
        dbCheck(error);
      }
      ok(res, { deleted: true });
    }),
  );
  r.get(
    "/preferences",
    asyncRoute(async (_req, res) => {
      const c = ctx(res);
      if (demo) {
        ok(
          res,
          store.state.preferences[c.user.id] || {
            interests: [],
            currency: "INR",
            email: false,
          },
        );
        return;
      }
      const [{ data: preferences, error }, { data: notifications }] =
        await Promise.all([
          c
            .db!.from("user_preferences")
            .select("*")
            .eq("user_id", c.user.id)
            .single(),
          c
            .db!.from("notification_preferences")
            .select("*")
            .eq("user_id", c.user.id)
            .single(),
        ]);
      dbCheck(error);
      ok(res, { ...preferences, ...notifications });
    }),
  );
  r.put(
    "/preferences",
    asyncRoute(async (req, res) => {
      const input = z
          .object({
            interests: z.array(text(80)).max(15),
            currency: z.enum([
              "INR",
              "USD",
              "EUR",
              "GBP",
              "JPY",
              "SGD",
              "AED",
              "THB",
            ]),
            email: z.boolean(),
            departure: z.boolean().default(true),
            activities: z.boolean().default(true),
            collaboration: z.boolean().default(true),
            budget: z.boolean().default(true),
            itinerary: z.boolean().default(true),
          })
          .parse(req.body),
        c = ctx(res);
      if (demo) {
        store.state.preferences[c.user.id] = input;
        await store.persist();
      } else {
        const { interests, currency, ...notifications } = input;
        const { error } = await c
          .db!.from("user_preferences")
          .upsert({ user_id: c.user.id, interests, currency });
        dbCheck(error);
        const { error: err } = await c
          .db!.from("notification_preferences")
          .upsert({ user_id: c.user.id, ...notifications });
        dbCheck(err);
      }
      ok(res, input);
    }),
  );
  r.get(
    "/saved",
    asyncRoute(async (_req, res) => {
      const c = ctx(res);
      if (demo) {
        ok(res, store.state.saved[c.user.id] || []);
        return;
      }
      const { data, error } = await c
        .db!.from("saved_destinations")
        .select("destination_slug")
        .eq("user_id", c.user.id);
      dbCheck(error);
      ok(res, data?.map((d) => d.destination_slug) || []);
    }),
  );
  r.put(
    "/saved/:slug",
    asyncRoute(async (req, res) => {
      const slug = z
          .string()
          .regex(/^[a-z0-9-]{1,80}$/)
          .parse(req.params.slug),
        { saved } = z.object({ saved: z.boolean() }).parse(req.body),
        c = ctx(res);
      if (demo) {
        const list = store.state.saved[c.user.id] || [];
        store.state.saved[c.user.id] = saved
          ? [...new Set([...list, slug])]
          : list.filter((s) => s !== slug);
        await store.persist();
      } else {
        const query = saved
          ? c
              .db!.from("saved_destinations")
              .upsert(
                { user_id: c.user.id, destination_slug: slug },
                { onConflict: "user_id,destination_slug" },
              )
          : c
              .db!.from("saved_destinations")
              .delete()
              .eq("user_id", c.user.id)
              .eq("destination_slug", slug);
        const { error } = await query;
        dbCheck(error);
      }
      ok(res, { saved });
    }),
  );
  r.get(
    "/notifications",
    asyncRoute(async (_req, res) => {
      const c = ctx(res);
      if (demo) {
        ok(
          res,
          store.state.notifications
            .filter((n) => n.userId === c.user.id)
            .slice(-50)
            .reverse(),
        );
        return;
      }
      const { data, error } = await c
        .db!.from("notifications")
        .select("id,title,body,read,tripId:trip_id,createdAt:created_at")
        .eq("user_id", c.user.id)
        .order("created_at", { ascending: false })
        .limit(50);
      dbCheck(error);
      ok(res, data);
    }),
  );
  r.patch(
    "/notifications/read",
    asyncRoute(async (_req, res) => {
      const c = ctx(res);
      if (demo) {
        store.state.notifications
          .filter((n) => n.userId === c.user.id)
          .forEach((n) => (n.read = true));
        await store.persist();
      } else {
        const { error } = await c
          .db!.from("notifications")
          .update({ read: true })
          .eq("user_id", c.user.id);
        dbCheck(error);
      }
      ok(res, { saved: true });
    }),
  );
  r.post(
    "/reports",
    asyncRoute(async (req, res) => {
      const input = z
        .object({
          contentType: text(80).min(1),
          contentId: uuid.optional(),
          reason: text(3000).min(5),
        })
        .parse(req.body);
      if (demo)
        throw new AppError(
          503,
          "DEMO_LIMITATION",
          "Content moderation requires a configured production account.",
        );
      const { error } = await ctx(res)
        .db!.from("content_reports")
        .insert({
          user_id: ctx(res).user.id,
          content_type: input.contentType,
          content_id: input.contentId,
          reason: input.reason,
        });
      dbCheck(error);
      ok(res, { submitted: true });
    }),
  );
  r.use("/admin", requireAdmin);
  r.post(
    "/admin/users/:id/action",
    asyncRoute(async (req, res) => {
      const input = userAction.parse(req.body);
      ok(
        res,
        await manageUser(ctx(res), uuid.parse(req.params.id), input.action),
      );
    }),
  );
  r.get(
    "/admin/overview",
    asyncRoute(async (_req, res) => {
      const db = ctx(res).db!;
      const tables = [
        "profiles",
        "trips",
        "knowledge_documents",
        "content_reports",
        "ai_usage_logs",
        "ai_generation_jobs",
      ] as const;
      const counts = await Promise.all(
        tables.map(async (table) => {
          const { count, error } = await (
            table === "profiles" ? db : serviceClient()
          )
            .from(table)
            .select("*", { head: true, count: "exact" });
          dbCheck(error);
          return [table, count || 0];
        }),
      );
      const { data: usage, error } = await db
        .from("ai_usage_logs")
        .select(
          "model,input_tokens,output_tokens,estimated_cost_usd,cost_configured,created_at",
        )
        .order("created_at", { ascending: false })
        .limit(500);
      dbCheck(error);
      ok(res, {
        counts: Object.fromEntries(counts),
        usage,
        providers: Object.fromEntries(providerHealth),
        costRatesConfigured: config.GEMINI_INPUT_USD_PER_MILLION > 0,
      });
    }),
  );
  r.get(
    "/admin/:resource",
    asyncRoute(async (req, res) => {
      const table = z
        .enum([
          "profiles",
          "destinations",
          "knowledge_documents",
          "content_reports",
          "ai_generation_jobs",
          "audit_logs",
          "feature_flags",
        ])
        .parse(req.params.resource);
      const page = Math.max(1, Number(req.query.page) || 1);
      const { data, error, count } = await (
        table === "ai_generation_jobs" ? serviceClient() : ctx(res).db!
      )
        .from(table)
        .select("*", { count: "exact" })
        .range((page - 1) * 30, page * 30 - 1);
      dbCheck(error);
      res.json({ data, meta: { total: count, page, limit: 30 } });
    }),
  );
  r.post(
    "/admin/knowledge",
    asyncRoute(async (req, res) => {
      if (demo)
        throw new AppError(
          503,
          "DEMO_LIMITATION",
          "Knowledge ingestion needs production services.",
        );
      ok(res, await ingest(ctx(res), ingestionSchema.parse(req.body)));
    }),
  );
  r.patch(
    "/admin/feature_flags/:id",
    asyncRoute(async (req, res) => {
      const { enabled } = z.object({ enabled: z.boolean() }).parse(req.body);
      const { error } = await ctx(res)
        .db!.from("feature_flags")
        .update({ enabled })
        .eq("id", uuid.parse(req.params.id));
      dbCheck(error);
      ok(res, { saved: true });
    }),
  );
  r.patch(
    "/admin/content_reports/:id",
    asyncRoute(async (req, res) => {
      const { status } = z
        .object({ status: z.enum(["resolved", "dismissed"]) })
        .parse(req.body);
      const { error } = await ctx(res)
        .db!.from("content_reports")
        .update({ status })
        .eq("id", uuid.parse(req.params.id));
      dbCheck(error);
      ok(res, { saved: true });
    }),
  );
  r.patch(
    "/admin/destinations/:id",
    asyncRoute(async (req, res) => {
      const input = z
        .object({
          name: text(120).min(1),
          description: text(3000).min(1),
          published: z.boolean(),
        })
        .parse(req.body);
      const { error } = await ctx(res)
        .db!.from("destinations")
        .update(input)
        .eq("id", uuid.parse(req.params.id));
      dbCheck(error);
      clearCatalogCache();
      ok(res, { saved: true });
    }),
  );
  r.delete(
    "/admin/knowledge_documents/:id",
    asyncRoute(async (req, res) => {
      const { error } = await ctx(res)
        .db!.from("knowledge_documents")
        .delete()
        .eq("id", uuid.parse(req.params.id));
      dbCheck(error);
      ok(res, { deleted: true });
    }),
  );
  return r;
}
