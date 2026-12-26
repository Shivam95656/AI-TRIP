import type { RequestHandler } from "express";
import { randomUUID } from "node:crypto";
import { demo } from "../config.ts";
import { AppError, asyncRoute } from "../lib/errors.ts";
import { clientFor, store, type Context } from "../repositories/store.ts";
export const authenticate: RequestHandler = asyncRoute(
  async (req, res, next) => {
    if (demo) {
      let id = req.signedCookies?.tripai_demo as string | undefined;
      if (!id) {
        id = randomUUID();
        res.cookie("tripai_demo", id, {
          signed: true,
          httpOnly: true,
          sameSite: "strict",
          secure: false,
          maxAge: 7 * 86400000,
          path: "/api",
        });
      }
      let user = store.state.users.find((u) => u.id === id);
      if (!user) {
        user = { id, email: "", name: "Explorer", role: "traveller" };
        store.state.users.push(user);
        await store.persist();
      }
      res.locals.ctx = { user } satisfies Context;
      next();
      return;
    }
    const token = req.headers.authorization?.match(/^Bearer (.+)$/)?.[1];
    if (!token)
      throw new AppError(401, "UNAUTHENTICATED", "Please sign in to continue.");
    const db = clientFor(token);
    const { data, error } = await db.auth.getUser(token);
    if (error || !data.user)
      throw new AppError(
        401,
        "UNAUTHENTICATED",
        "Your session expired. Please sign in again.",
      );
    const [{ data: profile }, { data: roles }] = await Promise.all([
      db
        .from("profiles")
        .select("display_name,avatar_path")
        .eq("id", data.user.id)
        .single(),
      db.from("user_roles").select("role").eq("user_id", data.user.id),
    ]);
    let avatarUrl: string | undefined;
    if (profile?.avatar_path && req.path === "/auth/me") {
      const { data: avatar } = await db.storage
        .from("avatars")
        .createSignedUrl(profile.avatar_path, 300);
      avatarUrl = avatar?.signedUrl;
    }
    res.locals.ctx = {
      db,
      user: {
        id: data.user.id,
        email: data.user.email || "",
        avatarUrl,
        name: profile?.display_name || "Traveller",
        role: roles?.some((r) => r.role === "administrator")
          ? "administrator"
          : "traveller",
      },
    } satisfies Context;
    next();
  },
);
export const requireAdmin: RequestHandler = (_req, res, next) => {
  if ((res.locals.ctx as Context).user.role !== "administrator") {
    next(new AppError(403, "FORBIDDEN", "Administrator access required."));
    return;
  }
  next();
};
