import { emailQueue } from "./services/email.ts";
import { destinations } from "@tripai/shared";
import { activityReminderWindow } from "./domain/reminders.ts";
import { Worker, Queue } from "bullmq";
import { config, demo } from "./config.ts";
import { serviceClient, dbCheck, type Context } from "./repositories/store.ts";
import {
  redisConnection,
  readJob,
  runGeneration,
  generationQueue,
} from "./services/jobs.ts";
import { logger } from "./lib/errors.ts";
import { fetchProvider } from "./services/providers.ts";
if (demo || !config.REDIS_URL)
  throw new Error(
    "The production worker requires DEMO_MODE=false, Supabase and REDIS_URL.",
  );
const db = serviceClient();
const worker = new Worker(
  "tripai-generation",
  async (job) => {
    const { userId, jobId } = job.data as { userId: string; jobId: string };
    const { data: profile, error } = await db
      .from("profiles")
      .select("display_name")
      .eq("id", userId)
      .single();
    dbCheck(error);
    const ctx: Context = {
      user: {
        id: userId,
        name: profile!.display_name,
        email: "",
        role: "traveller",
      },
      db,
      workerJobId: jobId,
    };
    const generation = await readJob(ctx, jobId);
    if (generation.status === "completed" || generation.status === "cancelled")
      return;
    await runGeneration(ctx, generation);
  },
  { connection: redisConnection(), concurrency: 2 },
);
const notifications = new Queue("tripai-notifications", {
  connection: redisConnection(),
  defaultJobOptions: {
    attempts: 5,
    backoff: { type: "exponential", delay: 10000 },
    removeOnComplete: 500,
    removeOnFail: 500,
  },
});
const notificationWorker = new Worker(
  "tripai-notifications",
  async (job) => {
    const { userId, title, body, dedupeKey, tripId, kind } = job.data as {
      userId: string;
      title: string;
      body: string;
      dedupeKey: string;
      tripId: string;
      kind?: "departure" | "activities";
    };
    const { data: preferences } = await db
      .from("notification_preferences")
      .select("email,departure,activities")
      .eq("user_id", userId)
      .single();
    if (kind && preferences?.[kind] === false) return;
    const { error } = await db.from("notifications").upsert(
      {
        user_id: userId,
        title,
        body,
        trip_id: tripId,
        dedupe_key: dedupeKey,
        kind: kind || "departure",
      },
      { onConflict: "dedupe_key", ignoreDuplicates: true },
    );
    dbCheck(error);
  },
  { connection: redisConnection(), concurrency: 3 },
);
const emailWorker = new Worker(
  "tripai-email",
  async (job) => {
    if (!config.EMAIL_API_KEY || !config.EMAIL_FROM) return;
    let recipient: string | undefined, subject: string, body: string;
    if (job.name === "invitation") {
      recipient = job.data.email;
      subject = `Invitation to ${job.data.title}`;
      body = `You have been invited to plan a trip on TripAI. Sign in with this email address to accept within seven days: ${job.data.url}`;
    } else {
      const { data: notification, error } = await db
        .from("notifications")
        .select("*")
        .eq("id", job.data.notificationId)
        .single();
      dbCheck(error);
      if (!notification || notification.email_sent_at) return;
      const { data: preferences, error: prefError } = await db
        .from("notification_preferences")
        .select("*")
        .eq("user_id", notification.user_id)
        .single();
      dbCheck(prefError);
      if (!preferences?.email || preferences[notification.kind] === false)
        return;
      const { data, error: authError } = await db.auth.admin.getUserById(
        notification.user_id,
      );
      if (authError) throw authError;
      recipient = data.user.email;
      subject = notification.title;
      body = `${notification.body}\n\n${config.WEB_ORIGIN}/app/trips/${notification.trip_id}`;
    }
    if (!recipient) return;
    await fetchProvider("email", new URL("https://api.resend.com/emails"), {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.EMAIL_API_KEY}`,
        "Content-Type": "application/json",
        "Idempotency-Key": job.id!,
      },
      body: JSON.stringify({
        from: config.EMAIL_FROM,
        to: recipient,
        subject,
        text: body,
      }),
    });
    if (job.data.notificationId) {
      const { error } = await db
        .from("notifications")
        .update({ email_sent_at: new Date().toISOString() })
        .eq("id", job.data.notificationId);
      dbCheck(error);
    }
  },
  { connection: redisConnection(), concurrency: 3 },
);
async function scheduleEmail() {
  if (!config.EMAIL_API_KEY || !config.EMAIL_FROM) return;
  const { data, error } = await db
    .from("notifications")
    .select("id,user_id,kind")
    .is("email_sent_at", null)
    .gte("created_at", new Date(Date.now() - 86400000).toISOString())
    .limit(200);
  dbCheck(error);
  for (const item of data || [])
    await emailQueue().add(
      "notification",
      { notificationId: item.id },
      { jobId: `notification-${item.id}` },
    );
}
async function scheduleReminders() {
  await scheduleEmail();
  const { data: queued, error: queueError } = await db
    .from("ai_generation_jobs")
    .select("id,user_id")
    .eq("status", "queued")
    .limit(100);
  dbCheck(queueError);
  for (const item of queued || [])
    await generationQueue().add(
      "generate",
      { jobId: item.id, userId: item.user_id },
      { jobId: item.id },
    );
  const today = new Date().toISOString().slice(0, 10),
    tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
  const { data: trips, error } = await db
    .from("trips")
    .select("id,owner_id,title,start_date")
    .eq("start_date", tomorrow)
    .in("status", ["planned", "active"]);
  dbCheck(error);
  for (const trip of trips || []) {
    const { data: pref } = await db
      .from("notification_preferences")
      .select("departure")
      .eq("user_id", trip.owner_id)
      .single();
    if (pref?.departure === false) continue;
    const dedupeKey = `departure-${trip.id}-${today}`;
    await notifications.add(
      "departure",
      {
        userId: trip.owner_id,
        kind: "departure",
        title: "Your next chapter starts tomorrow",
        body: `A little reminder: ${trip.title} is nearly here. Check your documents and final arrangements.`,
        tripId: trip.id,
        dedupeKey,
      },
      { jobId: dedupeKey },
    );
  }
  const { data: active, error: activeError } = await db
    .from("trips")
    .select("id,owner_id,title,plan")
    .in("status", ["planned", "active"])
    .gte("end_date", today)
    .lte("start_date", tomorrow);
  dbCheck(activeError);
  for (const trip of active || []) {
    const { data: days, error: daysError } = await db
      .from("trip_days")
      .select("id,date")
      .eq("trip_id", trip.id)
      .gte("date", today)
      .lte("date", tomorrow);
    dbCheck(daysError);
    for (const day of days || []) {
      const { data: activities, error: activityError } = await db
        .from("itinerary_activities")
        .select("id,title,start_time,location")
        .eq("day_id", day.id);
      dbCheck(activityError);
      for (const activity of activities || []) {
        const destination =
          destinations.find((d) =>
            activity.location.toLowerCase().includes(d.name.toLowerCase()),
          ) ||
          (trip.plan.destinations.length === 1
            ? destinations.find(
                (d) =>
                  trip.plan.destinations[0] === d.name ||
                  trip.plan.destinations[0] === d.id,
              )
            : undefined);
        if (
          !destination?.timezone ||
          !activityReminderWindow(
            day.date,
            activity.start_time,
            destination.timezone,
          )
        )
          continue;
        const dedupeKey = `activity-${activity.id}-${day.date}-${activity.start_time.replaceAll(":", "")}`;
        await notifications.add(
          "activity",
          {
            userId: trip.owner_id,
            title: "Your next stop is coming up",
            body: `${activity.title} starts at ${activity.start_time.slice(0, 5)} (${destination.timezone}).`,
            tripId: trip.id,
            dedupeKey,
            kind: "activities",
          },
          { jobId: dedupeKey },
        );
      }
    }
  }
}
await scheduleReminders().catch(() =>
  logger.error("Reminder scheduling failed"),
);
const timer = setInterval(
  () =>
    void scheduleReminders().catch(() =>
      logger.error("Reminder scheduling failed"),
    ),
  15 * 60 * 1000,
);
worker.on("failed", (job, error) =>
  logger.error(
    { jobId: job?.id, errorType: error.name },
    "Generation job failed",
  ),
);
notificationWorker.on("failed", (job, error) =>
  logger.error(
    { jobId: job?.id, errorType: error.name },
    "Notification job failed",
  ),
);
emailWorker.on("failed", (job, error) =>
  logger.error({ jobId: job?.id, errorType: error.name }, "Email job failed"),
);
logger.info("TripAI background workers ready");
for (const signal of ["SIGTERM", "SIGINT"])
  process.on(signal, () => {
    clearInterval(timer);
    void Promise.all([
      worker.close(),
      notificationWorker.close(),
      notifications.close(),
      emailWorker.close(),
      emailQueue().close(),
    ]).then(() => process.exit(0));
  });
