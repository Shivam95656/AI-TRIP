import { randomUUID } from "node:crypto";
import { Queue, UnrecoverableError } from "bullmq";
import { Redis } from "ioredis";
import type { GenerationJob } from "@tripai/shared";
import { config, demo } from "../config.ts";
import {
  store,
  TripRepository,
  notify,
  dbCheck,
  type Context,
} from "../repositories/store.ts";
import { requireFeature } from "./features.ts";
import { generateItinerary } from "./ai.ts";
import { AppError, logger } from "../lib/errors.ts";
const controllers = new Map<string, AbortController>();
let queue: Queue | undefined;
export const redisConnection = () =>
  new Redis(config.REDIS_URL!, { maxRetriesPerRequest: null });
export function generationQueue() {
  if (!config.REDIS_URL)
    throw new AppError(
      503,
      "QUEUE_NOT_CONFIGURED",
      "Reliable AI generation requires Redis. Your draft is saved.",
    );
  return (queue ||= new Queue("tripai-generation", {
    connection: redisConnection(),
    defaultJobOptions: {
      attempts: 3,
      backoff: { type: "exponential", delay: 2000 },
      removeOnComplete: 100,
      removeOnFail: 100,
    },
  }));
}
export async function readJob(
  ctx: Context,
  id: string,
): Promise<GenerationJob> {
  if (demo) {
    const job = store.state.jobs.find(
      (j) => j.id === id && j.userId === ctx.user.id,
    );
    if (!job) throw new AppError(404, "NOT_FOUND", "Generation not found.");
    return job;
  }
  const { data, error } = await ctx
    .db!.from("ai_generation_jobs")
    .select(
      "id,tripId:trip_id,userId:user_id,status,progress,stage,error,createdAt:created_at",
    )
    .eq("id", id)
    .eq("user_id", ctx.user.id)
    .single();
  dbCheck(error);
  if (!data) throw new AppError(404, "NOT_FOUND", "Generation not found.");
  return data as unknown as GenerationJob;
}
export async function updateJob(
  ctx: Context,
  id: string,
  patch: Partial<GenerationJob>,
) {
  if (demo) {
    const job = store.state.jobs.find(
      (j) => j.id === id && j.userId === ctx.user.id,
    );
    if (job) Object.assign(job, patch);
    await store.persist();
  } else {
    const { error } = await ctx
      .db!.from("ai_generation_jobs")
      .update(patch)
      .eq("id", id)
      .eq("user_id", ctx.user.id);
    dbCheck(error);
  }
}
export async function runGeneration(ctx: Context, job: GenerationJob) {
  const controller = new AbortController();
  controllers.set(job.id, controller);
  try {
    if ((await readJob(ctx, job.id)).status === "cancelled") return;
    const repo = new TripRepository(ctx),
      trip = await repo.get(job.tripId, true);
    await updateJob(ctx, job.id, { status: "running" });
    const itinerary = await generateItinerary(
      ctx,
      trip,
      async (progress, stage) => {
        if ((await readJob(ctx, job.id)).status === "cancelled")
          controller.abort();
        controller.signal.throwIfAborted();
        await updateJob(ctx, job.id, { progress, stage });
      },
      controller.signal,
    );
    controller.signal.throwIfAborted();
    if ((await readJob(ctx, job.id)).status === "cancelled") return;
    await repo.update(trip.id, trip.revision, { itinerary, status: "planned" });
    await updateJob(ctx, job.id, {
      status: "completed",
      progress: 100,
      stage: "Your itinerary is ready",
    });
    await notify(
      ctx,
      "Your next chapter is ready",
      `${trip.title} has a new itinerary.`,
      trip.id,
    ).catch(() =>
      logger.warn({ jobId: job.id }, "Itinerary saved but notification failed"),
    );
  } catch (error) {
    const cancelled =
      controller.signal.aborted ||
      (await readJob(ctx, job.id)).status === "cancelled";
    await updateJob(ctx, job.id, {
      status: cancelled ? "cancelled" : "failed",
      stage: cancelled ? "Generation cancelled" : "Generation needs attention",
      error: cancelled
        ? undefined
        : error instanceof AppError
          ? error.message
          : "Generation failed. Your existing trip is unchanged.",
    });
    if (!cancelled && !demo) {
      if (error instanceof AppError && error.status === 409)
        throw new UnrecoverableError(error.message);
      throw error;
    }
  } finally {
    controllers.delete(job.id);
  }
}
export async function startGeneration(
  ctx: Context,
  tripId: string,
  idempotencyKey: string,
) {
  await new TripRepository(ctx).get(tripId, true);
  await requireFeature(ctx, "ai_generation");
  if (!demo && !config.GEMINI_API_KEY)
    throw new AppError(
      503,
      "AI_NOT_CONFIGURED",
      "Gemini is not configured. Your trip draft has been saved.",
    );
  if (!demo) generationQueue();
  if (demo) {
    const existing = store.state.jobs.find(
      (j) =>
        j.tripId === tripId &&
        j.userId === ctx.user.id &&
        (j.idempotencyKey === idempotencyKey ||
          j.status === "queued" ||
          j.status === "running"),
    );
    if (existing) return existing;
  } else {
    const { data } = await ctx
      .db!.from("ai_generation_jobs")
      .select("id,trip_id")
      .eq("user_id", ctx.user.id)
      .eq("idempotency_key", idempotencyKey)
      .maybeSingle();
    if (data) {
      if (data.trip_id !== tripId)
        throw new AppError(
          409,
          "IDEMPOTENCY_CONFLICT",
          "Use a different request key for a different trip.",
        );
      return readJob(ctx, data.id);
    }
  }
  const job: GenerationJob = {
    id: randomUUID(),
    idempotencyKey,
    tripId,
    userId: ctx.user.id,
    status: "queued",
    progress: 0,
    stage: "Getting ready",
    createdAt: new Date().toISOString(),
  };
  if (demo) {
    store.state.jobs.push(job);
    await store.persist();
    setTimeout(() => {
      void runGeneration(ctx, job).catch(() =>
        logger.error("Demo generation failed"),
      );
    }, 20);
  } else {
    const { error } = await ctx.db!.from("ai_generation_jobs").insert({
      id: job.id,
      trip_id: tripId,
      user_id: ctx.user.id,
      status: "queued",
      progress: 0,
      stage: job.stage,
      idempotency_key: idempotencyKey,
    });
    dbCheck(error);
    await generationQueue().add(
      "generate",
      { jobId: job.id, userId: ctx.user.id },
      { jobId: job.id },
    );
  }
  return job;
}
export async function cancelGeneration(ctx: Context, id: string) {
  const job = await readJob(ctx, id);
  if (job.status === "completed" || job.status === "failed") return job;
  controllers.get(id)?.abort();
  await updateJob(ctx, id, {
    status: "cancelled",
    stage: "Generation cancelled",
  });
  return readJob(ctx, id);
}
