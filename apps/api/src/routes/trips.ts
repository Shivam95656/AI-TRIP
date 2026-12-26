import { queueInvitation } from "../services/email.ts";
import { roadRoute } from "../services/providers.ts";
import { Router } from "express";
import { z } from "zod";
import multer from "multer";
import { randomBytes, createHash, randomUUID } from "node:crypto";
import {
  tripCreateSchema,
  tripUpdateSchema,
  expenseSchema,
  uuid,
  chatSchema,
  text,
  invitationSchema,
} from "@tripai/validation";
import { tripDates } from "@tripai/shared";
import { config, demo } from "../config.ts";
import { asyncRoute, AppError } from "../lib/errors.ts";
import {
  TripRepository,
  store,
  dbCheck,
  notify,
  type Context,
} from "../repositories/store.ts";
import { budgetSummary } from "../domain/money.ts";
import { optimizeRoute, itineraryWarnings } from "../domain/routes.ts";
import {
  startGeneration,
  readJob,
  cancelGeneration,
} from "../services/jobs.ts";
import { validateTripItinerary, assistant } from "../services/ai.ts";
import { expenseCsv, tripPdf, calendarIcs } from "../services/exports.ts";
import {
  uploadDocument,
  listDocuments,
  downloadDocument,
  deleteDocument,
} from "../services/documents.ts";
import { discoveryLinks, weather } from "../services/providers.ts";
import { requireFeature } from "../services/features.ts";
import { findDestination } from "../domain/recommendations.ts";
const ctx = (res: { locals: Record<string, unknown> }) =>
  res.locals.ctx as Context;
const ok = (res: { json: (x: unknown) => unknown }, data: unknown) =>
  res.json({ data });
export const hashToken = (s: string) =>
  createHash("sha256").update(s).digest("hex");
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024, files: 1, fields: 0 },
});
export function tripRoutes() {
  const r = Router();
  r.get(
    "/trips",
    asyncRoute(async (req, res) => {
      const all = await new TripRepository(ctx(res)).list();
      const page = Math.max(1, Number(req.query.page) || 1),
        limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
      const filtered = all.filter(
        (t) =>
          (!req.query.status || t.status === req.query.status) &&
          (!req.query.search ||
            t.title
              .toLowerCase()
              .includes(String(req.query.search).toLowerCase())),
      );
      res.json({
        data: filtered.slice((page - 1) * limit, page * limit),
        meta: { total: filtered.length, page, limit },
      });
    }),
  );
  r.post(
    "/trips",
    asyncRoute(async (req, res) => {
      const trip = await new TripRepository(ctx(res)).create(
        tripCreateSchema.parse(req.body),
      );
      res.status(201).json({ data: trip });
    }),
  );
  r.get(
    "/trips/:id",
    asyncRoute(async (req, res) =>
      ok(
        res,
        await new TripRepository(ctx(res)).get(uuid.parse(req.params.id)),
      ),
    ),
  );
  r.patch(
    "/trips/:id",
    asyncRoute(async (req, res) => {
      const { revision, ...patch } = tripUpdateSchema.parse(req.body),
        repo = new TripRepository(ctx(res)),
        trip = await repo.get(uuid.parse(req.params.id), true);
      if (patch.itinerary)
        validateTripItinerary(patch.itinerary, {
          ...trip,
          plan: patch.plan || trip.plan,
        });
      if (
        patch.plan &&
        trip.itinerary &&
        !patch.itinerary &&
        (patch.plan.startDate !== trip.plan.startDate ||
          patch.plan.endDate !== trip.plan.endDate)
      )
        throw new AppError(
          422,
          "REGENERATE_REQUIRED",
          "Create a new itinerary when changing trip dates.",
        );
      ok(res, await repo.update(trip.id, revision, patch));
    }),
  );
  r.delete(
    "/trips/:id",
    asyncRoute(async (req, res) => {
      const id = uuid.parse(req.params.id);
      await new TripRepository(ctx(res)).get(id, true, true);
      for (const d of await listDocuments(ctx(res), id))
        await deleteDocument(ctx(res), id, d.id);
      await new TripRepository(ctx(res)).delete(id);
      ok(res, { deleted: true });
    }),
  );
  r.post(
    "/trips/:id/generate",
    asyncRoute(async (req, res) => {
      const key = z
        .string()
        .min(8)
        .max(120)
        .parse(req.header("Idempotency-Key"));
      res.status(202).json({
        data: await startGeneration(ctx(res), uuid.parse(req.params.id), key),
      });
    }),
  );
  r.get(
    "/jobs/:id",
    asyncRoute(async (req, res) =>
      ok(res, await readJob(ctx(res), uuid.parse(req.params.id))),
    ),
  );
  r.delete(
    "/jobs/:id",
    asyncRoute(async (req, res) =>
      ok(res, await cancelGeneration(ctx(res), uuid.parse(req.params.id))),
    ),
  );
  r.get(
    "/trips/:id/versions",
    asyncRoute(async (req, res) =>
      ok(
        res,
        await new TripRepository(ctx(res)).versions(uuid.parse(req.params.id)),
      ),
    ),
  );
  r.get(
    "/trips/:id/warnings",
    asyncRoute(async (req, res) => {
      const trip = await new TripRepository(ctx(res)).get(
        uuid.parse(req.params.id),
      );
      ok(
        res,
        trip.itinerary
          ? itineraryWarnings(trip.itinerary, trip.plan.budgetMinor)
          : [],
      );
    }),
  );
  r.post(
    "/trips/:id/optimize",
    asyncRoute(async (req, res) => {
      const trip = await new TripRepository(ctx(res)).get(
        uuid.parse(req.params.id),
        true,
      );
      const { dayId } = z.object({ dayId: uuid }).parse(req.body);
      const day = trip.itinerary?.days.find((d) => d.id === dayId);
      if (!day) throw new AppError(404, "NOT_FOUND", "Day not found.");
      try {
        const optimized = optimizeRoute(day.activities);
        let roadComparison;
        if (
          config.OPENROUTESERVICE_API_KEY &&
          day.activities.length >= 2 &&
          day.activities.length <= 50
        ) {
          try {
            const [original, suggested] = await Promise.all([
              roadRoute(
                [...day.activities]
                  .sort((a, b) => a.startTime.localeCompare(b.startTime))
                  .map((a) => a.coordinates!),
              ),
              roadRoute(optimized.activities.map((a) => a.coordinates!)),
            ]);
            if (original.available && suggested.available)
              roadComparison = {
                originalKm: original.kilometres,
                optimizedKm: suggested.kilometres,
                savedMinutes: original.minutes - suggested.minutes,
                source: original.source,
              };
          } catch {
            /* Keep the validated geographic optimization available. */
          }
        }
        ok(res, { ...optimized, roadComparison, baseRevision: trip.revision });
      } catch (error) {
        throw new AppError(
          422,
          "COORDINATES_REQUIRED",
          (error as Error).message,
        );
      }
    }),
  );
  r.get(
    "/trips/:id/context",
    asyncRoute(async (req, res) => {
      const trip = await new TripRepository(ctx(res)).get(
          uuid.parse(req.params.id),
        ),
        dest = findDestination(trip.plan.destinations[0]);
      const forecast = dest
        ? await weather(dest.coordinates, trip.plan.startDate).catch(() => ({
            available: false,
            reason: "Weather is temporarily unavailable.",
          }))
        : {
            available: false,
            reason: "Destination coordinates are not available.",
          };
      ok(res, {
        weather: forecast,
        booking: discoveryLinks(
          trip.plan.destinations.join(", "),
          trip.plan.origin,
          trip.plan.startDate,
          trip.plan.endDate,
        ),
      });
    }),
  );
  r.get(
    "/trips/:id/expenses",
    asyncRoute(async (req, res) => {
      const repo = new TripRepository(ctx(res)),
        trip = await repo.get(uuid.parse(req.params.id)),
        expenses = await repo.expenses(trip.id);
      ok(res, {
        expenses,
        summary: budgetSummary(
          trip.plan.budgetMinor,
          expenses,
          trip.plan.currency,
          tripDates(trip.plan.startDate, trip.plan.endDate).length,
        ),
      });
    }),
  );
  r.post(
    "/trips/:id/expenses",
    asyncRoute(async (req, res) => {
      const repo = new TripRepository(ctx(res)),
        id = uuid.parse(req.params.id),
        expense = await repo.saveExpense(id, expenseSchema.parse(req.body));
      const trip = await repo.get(id),
        expenses = await repo.expenses(id);
      if (
        budgetSummary(trip.plan.budgetMinor, expenses, trip.plan.currency)
          .overBudget
      )
        await notify(
          ctx(res),
          "Budget check-in",
          `${trip.title} is over its planned budget.`,
          id,
          "budget",
        );
      res.status(201).json({ data: expense });
    }),
  );
  r.patch(
    "/trips/:id/expenses/:expenseId",
    asyncRoute(async (req, res) =>
      ok(
        res,
        await new TripRepository(ctx(res)).saveExpense(
          uuid.parse(req.params.id),
          expenseSchema.parse(req.body),
          uuid.parse(req.params.expenseId),
        ),
      ),
    ),
  );
  r.delete(
    "/trips/:id/expenses/:expenseId",
    asyncRoute(async (req, res) => {
      await new TripRepository(ctx(res)).deleteExpense(
        uuid.parse(req.params.id),
        uuid.parse(req.params.expenseId),
      );
      ok(res, { deleted: true });
    }),
  );
  r.get(
    "/trips/:id/comments",
    asyncRoute(async (req, res) =>
      ok(
        res,
        await new TripRepository(ctx(res)).comments(uuid.parse(req.params.id)),
      ),
    ),
  );
  r.post(
    "/trips/:id/comments",
    asyncRoute(async (req, res) => {
      const { body } = z.object({ body: text(3000).min(1) }).parse(req.body);
      ok(
        res,
        await new TripRepository(ctx(res)).comment(
          uuid.parse(req.params.id),
          body,
        ),
      );
    }),
  );
  r.get(
    "/trips/:id/collaborators",
    asyncRoute(async (req, res) => {
      const c = ctx(res),
        trip = await new TripRepository(c).get(uuid.parse(req.params.id));
      if (demo) {
        ok(res, {
          members: [{ id: c.user.id, user_id: c.user.id, role: "owner" }],
          demo: true,
        });
        return;
      }
      const { data, error } = await c
        .db!.from("trip_collaborators")
        .select("id,user_id,role")
        .eq("trip_id", trip.id);
      dbCheck(error);
      ok(res, {
        members: [
          { id: trip.ownerId, user_id: trip.ownerId, role: "owner" },
          ...(data || []),
        ],
        demo: false,
      });
    }),
  );
  r.post(
    "/trips/:id/invitations",
    asyncRoute(async (req, res) => {
      const c = ctx(res),
        trip = await new TripRepository(c).get(
          uuid.parse(req.params.id),
          true,
          true,
        ),
        input = invitationSchema.parse(req.body);
      if (demo)
        throw new AppError(
          503,
          "DEMO_LIMITATION",
          "Invitations require Supabase accounts. Demo sessions are deliberately isolated.",
        );
      const token = randomBytes(32).toString("base64url");
      const { error } = await c.db!.from("trip_invitations").insert({
        trip_id: trip.id,
        invited_by: c.user.id,
        email: input.email.toLowerCase(),
        role: input.role,
        token_hash: hashToken(token),
      });
      dbCheck(error);
      const emailQueued = await queueInvitation(
        input.email,
        `${config.WEB_ORIGIN}/invite/${token}`,
        trip.title,
        `invite-${hashToken(token)}`,
      ).catch(() => false);
      ok(res, {
        emailQueued,
        url: `${config.WEB_ORIGIN}/invite/${token}`,
        notice:
          "Share this private invitation with the named recipient. It expires in 7 days.",
      });
    }),
  );
  r.post(
    "/invitations/:token/accept",
    asyncRoute(async (req, res) => {
      if (demo)
        throw new AppError(
          503,
          "DEMO_LIMITATION",
          "Sign in with a Supabase account to accept invitations.",
        );
      const token = z.string().min(40).max(100).parse(req.params.token);
      const { data, error } = await ctx(res).db!.rpc("accept_invitation", {
        p_hash: hashToken(token),
      });
      dbCheck(error);
      ok(res, { tripId: data });
    }),
  );
  r.delete(
    "/trips/:id/collaborators/:member",
    asyncRoute(async (req, res) => {
      const trip = await new TripRepository(ctx(res)).get(
        uuid.parse(req.params.id),
        true,
        true,
      );
      if (!demo) {
        const { error } = await ctx(res)
          .db!.from("trip_collaborators")
          .delete()
          .eq("trip_id", trip.id)
          .eq("id", uuid.parse(req.params.member));
        dbCheck(error);
      }
      ok(res, { deleted: true });
    }),
  );
  r.post(
    "/trips/:id/votes",
    asyncRoute(async (req, res) => {
      const c = ctx(res),
        trip = await new TripRepository(c).get(uuid.parse(req.params.id)),
        { activityId, value } = z
          .object({
            activityId: uuid,
            value: z.union([z.literal(1), z.literal(-1)]),
          })
          .parse(req.body);
      if (
        !trip.itinerary?.days.some((d) =>
          d.activities.some((a) => a.id === activityId),
        )
      )
        throw new AppError(404, "NOT_FOUND", "Activity not found.");
      if (demo)
        throw new AppError(
          503,
          "DEMO_LIMITATION",
          "Shared voting requires Supabase collaboration.",
        );
      const { error } = await c.db!.from("activity_votes").upsert(
        {
          trip_id: trip.id,
          activity_id: activityId,
          user_id: c.user.id,
          value,
        },
        { onConflict: "activity_id,user_id" },
      );
      dbCheck(error);
      ok(res, { saved: true });
    }),
  );
  r.get(
    "/trips/:id/documents",
    asyncRoute(async (req, res) =>
      ok(res, await listDocuments(ctx(res), uuid.parse(req.params.id))),
    ),
  );
  r.post(
    "/trips/:id/documents",
    upload.single("file"),
    asyncRoute(async (req, res) => {
      if (!req.file) throw new AppError(422, "FILE_REQUIRED", "Choose a file.");
      res.status(201).json({
        data: await uploadDocument(
          ctx(res),
          uuid.parse(req.params.id),
          req.file,
        ),
      });
    }),
  );
  r.get(
    "/trips/:id/documents/:documentId",
    asyncRoute(async (req, res) => {
      const result = await downloadDocument(
        ctx(res),
        uuid.parse(req.params.id),
        uuid.parse(req.params.documentId),
      );
      res.setHeader("Cache-Control", "no-store");
      if (result.buffer) {
        res.setHeader(
          "Content-Disposition",
          `attachment; filename*=UTF-8''${encodeURIComponent(result.record.name)}`,
        );
        res.type(result.record.mime).send(result.buffer);
      } else ok(res, { url: result.url, expiresIn: 60 });
    }),
  );
  r.delete(
    "/trips/:id/documents/:documentId",
    asyncRoute(async (req, res) => {
      await deleteDocument(
        ctx(res),
        uuid.parse(req.params.id),
        uuid.parse(req.params.documentId),
      );
      ok(res, { deleted: true });
    }),
  );
  r.get(
    "/trips/:id/export/:format",
    asyncRoute(async (req, res) => {
      const repo = new TripRepository(ctx(res)),
        trip = await repo.get(uuid.parse(req.params.id)),
        format = z
          .enum(["pdf", "expenses.pdf", "csv", "ics"])
          .parse(req.params.format);
      res.setHeader(
        "Content-Disposition",
        `attachment; filename="tripai-${trip.id}.${format === "expenses.pdf" ? "expenses.pdf" : format}"`,
      );
      res.setHeader("Cache-Control", "no-store");
      if (format === "csv")
        res.type("text/csv").send(expenseCsv(await repo.expenses(trip.id)));
      else if (format === "ics")
        res.type("text/calendar").send(calendarIcs(trip));
      else
        res
          .type("application/pdf")
          .send(
            await tripPdf(
              trip,
              format === "expenses.pdf"
                ? await repo.expenses(trip.id)
                : undefined,
            ),
          );
    }),
  );
  r.post(
    "/trips/:id/share",
    asyncRoute(async (req, res) => {
      await requireFeature(ctx(res), "public_sharing");
      const trip = await new TripRepository(ctx(res)).get(
        uuid.parse(req.params.id),
        true,
        true,
      );
      if (!trip.itinerary)
        throw new AppError(
          422,
          "NO_ITINERARY",
          "Generate an itinerary before sharing.",
        );
      const token = randomBytes(32).toString("base64url"),
        hash = hashToken(token),
        expiresAt = new Date(Date.now() + 7 * 86400000).toISOString();
      if (demo) {
        store.state.shares.push({ hash, tripId: trip.id, expiresAt });
        await store.persist();
      } else {
        const { error } = await ctx(res).db!.from("public_share_links").insert({
          trip_id: trip.id,
          token_hash: hash,
          expires_at: expiresAt,
        });
        dbCheck(error);
      }
      ok(res, { url: `${config.WEB_ORIGIN}/share/${token}`, expiresAt });
    }),
  );
  r.delete(
    "/trips/:id/share",
    asyncRoute(async (req, res) => {
      const trip = await new TripRepository(ctx(res)).get(
        uuid.parse(req.params.id),
        true,
        true,
      );
      if (demo) {
        store.state.shares = store.state.shares.filter(
          (s) => s.tripId !== trip.id,
        );
        await store.persist();
      } else {
        const { error } = await ctx(res)
          .db!.from("public_share_links")
          .update({ revoked_at: new Date().toISOString() })
          .eq("trip_id", trip.id);
        dbCheck(error);
      }
      ok(res, { revoked: true });
    }),
  );
  r.get(
    "/trips/:id/chat",
    asyncRoute(async (req, res) => {
      const c = ctx(res),
        trip = await new TripRepository(c).get(uuid.parse(req.params.id));
      if (demo) {
        ok(
          res,
          store.state.chats
            .filter((m) => m.tripId === trip.id && m.userId === c.user.id)
            .slice(-50),
        );
        return;
      }
      const { data: session } = await c
        .db!.from("chat_sessions")
        .select("id")
        .eq("trip_id", trip.id)
        .eq("user_id", c.user.id)
        .maybeSingle();
      if (!session) {
        ok(res, []);
        return;
      }
      const { data, error } = await c
        .db!.from("chat_messages")
        .select("id,role,content,createdAt:created_at")
        .eq("session_id", session.id)
        .order("created_at")
        .limit(50);
      dbCheck(error);
      ok(res, data);
    }),
  );
  r.post(
    "/trips/:id/chat",
    asyncRoute(async (req, res) => {
      const c = ctx(res),
        trip = await new TripRepository(c).get(uuid.parse(req.params.id)),
        { message } = chatSchema.parse(req.body),
        controller = new AbortController();
      res.on("close", () => controller.abort());
      let sessionId: string | undefined;
      let history: { role: string; content: string }[] = [];
      if (demo)
        history = store.state.chats
          .filter((m) => m.tripId === trip.id && m.userId === c.user.id)
          .slice(-12);
      else {
        const { data, error } = await c
          .db!.from("chat_sessions")
          .upsert(
            { trip_id: trip.id, user_id: c.user.id },
            { onConflict: "user_id,trip_id" },
          )
          .select("id")
          .single();
        dbCheck(error);
        sessionId = data!.id;
        const { data: messages } = await c
          .db!.from("chat_messages")
          .select("role,content")
          .eq("session_id", sessionId)
          .order("created_at", { ascending: false })
          .limit(12);
        history = (messages || []).reverse();
      }
      res.status(200).set({
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache, no-store",
        Connection: "keep-alive",
        "X-Accel-Buffering": "no",
      });
      res.flushHeaders();
      const send = (event: string, data: unknown) => {
        if (!res.destroyed)
          res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
      };
      send("status", {
        stage: demo
          ? "Preparing a demo answer"
          : "Retrieving trip context and composing a validated response",
      });
      const heartbeat = setInterval(() => {
        if (!res.destroyed) res.write(": heartbeat\n\n");
      }, 10000);
      try {
        let streamed = false;
        const result = await assistant(
          c,
          trip,
          message,
          history,
          controller.signal,
          (text) => {
            streamed = true;
            send("token", { text });
          },
        );
        if (!streamed)
          for (const part of result.text.match(/.{1,80}(?:\s|$)/gs) || [
            result.text,
          ])
            send("token", { text: part });
        send("result", result);
        if (demo) {
          for (const m of [
            { role: "user", content: message },
            { role: "assistant", content: result.text },
          ])
            store.state.chats.push({
              id: randomUUID(),
              tripId: trip.id,
              userId: c.user.id,
              ...m,
              createdAt: new Date().toISOString(),
            });
          await store.persist();
        } else {
          const { error } = await c.db!.from("chat_messages").insert([
            {
              session_id: sessionId,
              user_id: c.user.id,
              role: "user",
              content: message,
            },
            {
              session_id: sessionId,
              user_id: c.user.id,
              role: "assistant",
              content: result.text,
              proposal: result.proposal || null,
            },
          ]);
          dbCheck(error);
        }
        send("done", {});
      } catch (error) {
        send("error", {
          message:
            error instanceof AppError
              ? error.message
              : "The assistant could not complete this response.",
        });
      } finally {
        clearInterval(heartbeat);
        res.end();
      }
    }),
  );
  return r;
}
