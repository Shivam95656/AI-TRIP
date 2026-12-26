import { z } from "zod";
import { AppError } from "../lib/errors.ts";
import { serviceClient, dbCheck, type Context } from "../repositories/store.ts";
export const userAction = z.object({
  action: z.enum(["ban", "unban", "make_admin", "make_traveller"]),
});
export async function manageUser(
  ctx: Context,
  id: string,
  action: z.infer<typeof userAction>["action"],
) {
  if (ctx.user.role !== "administrator")
    throw new AppError(403, "FORBIDDEN", "Administrator access required.");
  if (id === ctx.user.id)
    throw new AppError(
      422,
      "SELF_MANAGEMENT_BLOCKED",
      "Use a separate administrator to change your own privileges.",
    );
  const admin = serviceClient();
  if (action === "ban" || action === "unban") {
    const { error } = await admin.auth.admin.updateUserById(id, {
      ban_duration: action === "ban" ? "87600h" : "none",
    });
    dbCheck(error);
  } else if (action === "make_admin") {
    const { error } = await admin
      .from("user_roles")
      .upsert(
        { user_id: id, role: "administrator" },
        { onConflict: "user_id,role" },
      );
    dbCheck(error);
  } else {
    const { error } = await admin
      .from("user_roles")
      .delete()
      .eq("user_id", id)
      .eq("role", "administrator");
    dbCheck(error);
  }
  const { error } = await admin.from("audit_logs").insert({
    actor_id: ctx.user.id,
    action: `user.${action}`,
    entity_type: "profile",
    entity_id: id,
  });
  dbCheck(error);
  return { saved: true };
}
