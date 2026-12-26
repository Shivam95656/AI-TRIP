import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type {
  Trip,
  Expense,
  TripComment,
  Notification,
  Version,
  User,
  GenerationJob,
  DocumentRecord,
  Itinerary,
} from "@tripai/shared";
import { config, demo } from "../config.ts";
import { AppError } from "../lib/errors.ts";

export interface DemoState {
  trips: Trip[];
  expenses: Expense[];
  comments: TripComment[];
  notifications: Notification[];
  versions: Version[];
  jobs: GenerationJob[];
  users: User[];
  saved: Record<string, string[]>;
  documents: DocumentRecord[];
  chats: {
    id: string;
    tripId: string;
    userId: string;
    role: string;
    content: string;
    createdAt: string;
  }[];
  shares: { hash: string; tripId: string; expiresAt: string }[];
  preferences: Record<string, Record<string, unknown>>;
}
const empty = (): DemoState => ({
  trips: [],
  expenses: [],
  comments: [],
  notifications: [],
  versions: [],
  jobs: [],
  users: [],
  saved: {},
  documents: [],
  chats: [],
  shares: [],
  preferences: {},
});
export class DemoStore {
  state: DemoState = empty();
  private queue: Promise<void> = Promise.resolve();
  constructor(private path?: string) {}
  async init() {
    if (this.path) {
      try {
        this.state = {
          ...empty(),
          ...JSON.parse(await readFile(resolve(this.path), "utf8")),
        };
        for (const job of this.state.jobs)
          if (job.status === "running" || job.status === "queued") {
            job.status = "failed";
            job.error = "Server restarted. Please retry generation.";
          }
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      }
    }
    return this;
  }
  async persist() {
    if (!this.path) return;
    const path = resolve(this.path),
      data = JSON.stringify(this.state);
    this.queue = this.queue
      .catch(() => {})
      .then(async () => {
        await mkdir(dirname(path), { recursive: true });
        await writeFile(`${path}.tmp`, data, { mode: 0o600 });
        await rename(`${path}.tmp`, path);
      });
    return this.queue;
  }
}
export const store = new DemoStore(
  config.NODE_ENV === "test" ? undefined : config.DEMO_STORAGE_PATH,
);
export interface Context {
  user: User;
  db?: SupabaseClient;
  workerJobId?: string;
}
export function clientFor(token: string) {
  return createClient(config.SUPABASE_URL!, config.SUPABASE_ANON_KEY!, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
export function serviceClient() {
  if (!config.SUPABASE_SERVICE_ROLE_KEY || !config.SUPABASE_URL)
    throw new AppError(
      503,
      "NOT_CONFIGURED",
      "This operation requires server-side Supabase configuration.",
    );
  return createClient(config.SUPABASE_URL, config.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
export function dbCheck(error: { message: string; code?: string } | null) {
  if (error) {
    if (error.code === "23505")
      throw new AppError(
        409,
        "RECORD_CONFLICT",
        "This operation already exists. Refresh or retry with the same request key.",
      );
    if (error.message.includes("REVISION_CONFLICT"))
      throw new AppError(
        409,
        "REVISION_CONFLICT",
        "This trip changed elsewhere. Reload before saving.",
      );
    if (error.code === "42501" || error.message.includes("FORBIDDEN"))
      throw new AppError(
        403,
        "FORBIDDEN",
        "You do not have permission for this action.",
      );
    throw new AppError(
      503,
      "DATABASE_ERROR",
      "The data service could not complete this request.",
    );
  }
}
export class TripRepository {
  constructor(
    private ctx: Context,
    private local = store,
  ) {}
  async list() {
    if (demo)
      return this.local.state.trips
        .filter((t) => t.ownerId === this.ctx.user.id)
        .map((t) => structuredClone(t));
    const { data, error } = await this.ctx.db!.rpc("list_my_trips");
    dbCheck(error);
    return (data || []) as Trip[];
  }
  async get(id: string, write = false, owner = false): Promise<Trip> {
    let trip: Trip | undefined;
    if (demo)
      trip = this.local.state.trips.find(
        (t) => t.id === id && t.ownerId === this.ctx.user.id,
      );
    else {
      const { data, error } = await this.ctx.db!.rpc("get_trip", { p_id: id });
      dbCheck(error);
      trip = data as Trip | undefined;
    }
    if (!trip) throw new AppError(404, "NOT_FOUND", "Trip not found.");
    if (
      (owner && trip.ownerId !== this.ctx.user.id) ||
      (write && trip.role === "viewer")
    )
      throw new AppError(
        403,
        "FORBIDDEN",
        "This trip is read-only for your account.",
      );
    return structuredClone(trip);
  }
  async create(input: Pick<Trip, "title" | "plan">): Promise<Trip> {
    const now = new Date().toISOString();
    const trip: Trip = {
      ...input,
      id: randomUUID(),
      ownerId: this.ctx.user.id,
      itinerary: null,
      status: "draft",
      revision: 0,
      createdAt: now,
      updatedAt: now,
      role: "owner",
    };
    if (demo) {
      this.local.state.trips.push(trip);
      await this.local.persist();
      return structuredClone(trip);
    }
    const { error } = await this.ctx.db!.from("trips").insert({
      id: trip.id,
      owner_id: trip.ownerId,
      title: trip.title,
      plan: trip.plan,
      start_date: trip.plan.startDate,
      end_date: trip.plan.endDate,
      currency: trip.plan.currency,
      budget_minor: trip.plan.budgetMinor,
    });
    dbCheck(error);
    return this.get(trip.id);
  }
  async update(
    id: string,
    revision: number,
    patch: Partial<Pick<Trip, "title" | "plan" | "itinerary" | "status">>,
  ) {
    await this.get(id, true);
    if (demo) {
      const trip = this.local.state.trips.find((t) => t.id === id)!;
      if (trip.revision !== revision)
        throw new AppError(
          409,
          "REVISION_CONFLICT",
          "This trip changed elsewhere. Reload before saving.",
        );
      if (patch.itinerary)
        this.local.state.versions.push({
          id: randomUUID(),
          tripId: id,
          revision: revision + 1,
          itinerary: structuredClone(patch.itinerary),
          createdAt: new Date().toISOString(),
        });
      Object.assign(trip, patch, {
        revision: revision + 1,
        updatedAt: new Date().toISOString(),
      });
      await this.local.persist();
      return structuredClone(trip);
    }
    const { error } = this.ctx.workerJobId
      ? await this.ctx.db!.rpc("save_generated_trip", {
          p_job_id: this.ctx.workerJobId,
          p_revision: revision,
          p_itinerary: patch.itinerary,
        })
      : await this.ctx.db!.rpc("save_trip", {
          p_id: id,
          p_revision: revision,
          p_patch: patch,
        });
    dbCheck(error);
    return this.get(id);
  }
  async delete(id: string) {
    await this.get(id, true, true);
    if (demo) {
      this.local.state.trips = this.local.state.trips.filter(
        (t) => t.id !== id,
      );
      for (const key of [
        "expenses",
        "comments",
        "versions",
        "jobs",
        "documents",
        "chats",
        "shares",
      ] as const)
        this.local.state[key] = this.local.state[key].filter(
          (t) => t.tripId !== id,
        ) as never;
      await this.local.persist();
    } else {
      const { error } = await this.ctx.db!.from("trips").delete().eq("id", id);
      dbCheck(error);
    }
  }
  async versions(id: string) {
    await this.get(id);
    if (demo)
      return this.local.state.versions
        .filter((v) => v.tripId === id)
        .sort((a, b) => b.revision - a.revision);
    const { data, error } = await this.ctx
      .db!.from("itinerary_versions")
      .select(
        "id,tripId:trip_id,revision,itinerary:snapshot,createdAt:created_at",
      )
      .eq("trip_id", id)
      .order("revision", { ascending: false })
      .limit(30);
    dbCheck(error);
    return data as unknown as Version[];
  }
  async expenses(id: string): Promise<Expense[]> {
    await this.get(id);
    if (demo) return this.local.state.expenses.filter((e) => e.tripId === id);
    const { data, error } = await this.ctx
      .db!.from("expenses")
      .select(
        "id,tripId:trip_id,title,amountMinor:amount_minor,currency,category,date,paidBy:paid_by,participants,receiptId:receipt_id,createdAt:created_at",
      )
      .eq("trip_id", id)
      .order("date");
    dbCheck(error);
    return data as unknown as Expense[];
  }
  async saveExpense(
    id: string,
    input: Omit<Expense, "id" | "tripId" | "createdAt">,
    expenseId?: string,
  ) {
    await this.get(id, true);
    const expense: Expense = {
      ...input,
      id: expenseId || randomUUID(),
      tripId: id,
      createdAt: new Date().toISOString(),
    };
    if (demo) {
      if (
        expenseId &&
        !this.local.state.expenses.some(
          (e) => e.id === expenseId && e.tripId === id,
        )
      )
        throw new AppError(404, "NOT_FOUND", "Expense not found.");
      this.local.state.expenses = this.local.state.expenses.filter(
        (e) => e.id !== expense.id,
      );
      this.local.state.expenses.push(expense);
      await this.local.persist();
    } else {
      const payload = {
        id: expense.id,
        trip_id: id,
        title: input.title,
        amount_minor: input.amountMinor,
        currency: input.currency,
        category: input.category,
        date: input.date,
        paid_by: input.paidBy,
        participants: input.participants,
        receipt_id: input.receiptId || null,
        created_by: this.ctx.user.id,
      };
      const query = expenseId
        ? this.ctx
            .db!.from("expenses")
            .update(payload)
            .eq("id", expenseId)
            .eq("trip_id", id)
        : this.ctx.db!.from("expenses").insert(payload);
      const { data, error } = await query.select("id");
      dbCheck(error);
      if (!data?.length)
        throw new AppError(404, "NOT_FOUND", "Expense not found.");
    }
    return expense;
  }
  async deleteExpense(id: string, expenseId: string) {
    await this.get(id, true);
    if (demo) {
      this.local.state.expenses = this.local.state.expenses.filter(
        (e) => !(e.id === expenseId && e.tripId === id),
      );
      await this.local.persist();
    } else {
      const { error } = await this.ctx
        .db!.from("expenses")
        .delete()
        .eq("trip_id", id)
        .eq("id", expenseId);
      dbCheck(error);
    }
  }
  async comments(id: string) {
    await this.get(id);
    if (demo) return this.local.state.comments.filter((c) => c.tripId === id);
    const { data, error } = await this.ctx
      .db!.from("trip_comments")
      .select(
        "id,tripId:trip_id,userId:user_id,author,body,createdAt:created_at",
      )
      .eq("trip_id", id)
      .order("created_at")
      .limit(100);
    dbCheck(error);
    return data as unknown as TripComment[];
  }
  async comment(id: string, body: string) {
    await this.get(id);
    const comment = {
      id: randomUUID(),
      tripId: id,
      userId: this.ctx.user.id,
      author: this.ctx.user.name,
      body,
      createdAt: new Date().toISOString(),
    };
    if (demo) {
      this.local.state.comments.push(comment);
      await this.local.persist();
    } else {
      const { error } = await this.ctx.db!.from("trip_comments").insert({
        id: comment.id,
        trip_id: id,
        user_id: comment.userId,
        author: comment.author,
        body,
      });
      dbCheck(error);
    }
    return comment;
  }
}
export async function notify(
  ctx: Context,
  title: string,
  body: string,
  tripId?: string,
  kind: "budget" | "itinerary" = "itinerary",
) {
  if (kind === "budget" || kind === "itinerary") {
    if (demo && store.state.preferences[ctx.user.id]?.[kind] === false) return;
    if (!demo) {
      const { data, error } = await ctx
        .db!.from("notification_preferences")
        .select("budget,itinerary")
        .eq("user_id", ctx.user.id)
        .single();
      dbCheck(error);
      if (data?.[kind] === false) return;
    }
  }
  const notification: Notification = {
    id: randomUUID(),
    userId: ctx.user.id,
    title,
    body,
    tripId,
    read: false,
    createdAt: new Date().toISOString(),
  };
  if (demo) {
    store.state.notifications.push(notification);
    await store.persist();
  } else {
    const { error } = await ctx.db!.from("notifications").insert({
      id: notification.id,
      user_id: ctx.user.id,
      title,
      body,
      trip_id: tripId,
      kind,
    });
    dbCheck(error);
  }
}
export function publicItinerary(itinerary: Itinerary) {
  return {
    ...itinerary,
    days: itinerary.days.map((d) => ({
      ...d,
      activities: d.activities.map((a) => ({ ...a, notes: "" })),
    })),
  };
}
