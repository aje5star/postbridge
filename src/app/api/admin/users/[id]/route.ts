import { NextRequest } from "next/server";
import { z } from "zod";
import { route, readJson, ok, requireApiAdmin, HttpError, requestIp } from "@/lib/http";
import { get, run, nowIso, all } from "@/lib/db";
import { logAudit } from "@/lib/audit";
import { rateLimit, tooManyRequests } from "@/lib/rate-limit";

const patchSchema = z.object({
  role: z.enum(["user", "admin"]).optional(),
  plan: z.enum(["free", "pro"]).optional(),
  verifyEmail: z.literal(true).optional(),
  workspaceId: z.string().optional(),
});

/** Manage a user account: role, email verification, plan override. */
export const PATCH = route(async (req: NextRequest, ctx) => {
  const admin = await requireApiAdmin();
  const limit = rateLimit(`admin-write:${admin.user.id}`, 120, 60 * 1000);
  if (!limit.ok) return tooManyRequests(limit.retryAfterSeconds);
  const { id } = await ctx.params;
  const input = await readJson(req, patchSchema);
  const user = await get<{ id: string; email: string }>(`SELECT id, email FROM users WHERE id = ?`, [id]);
  if (!user) throw new HttpError("User not found.", 404, "not_found");

  if (input.role) {
    if (user.id === admin.user.id && input.role !== "admin") throw new HttpError("You cannot remove your own administrator role.", 409, "self_demote");
    await run(`UPDATE profiles SET role = ?, updated_at = ? WHERE user_id = ?`, [input.role, nowIso(), id]);
    await logAudit({ workspaceId: admin.workspace.id, userId: admin.user.id, action: "admin.user_role_changed", entityType: "user", entityId: id, metadata: { role: input.role }, ip: requestIp(req) });
  }
  if (input.verifyEmail) {
    await run(`UPDATE users SET email_verified_at = COALESCE(email_verified_at, ?), updated_at = ? WHERE id = ?`, [nowIso(), nowIso(), id]);
    await logAudit({ workspaceId: admin.workspace.id, userId: admin.user.id, action: "admin.user_email_verified", entityType: "user", entityId: id, ip: requestIp(req) });
  }
  if (input.plan) {
    const wsId = input.workspaceId ?? (await get<{ id: string }>(`SELECT id FROM workspaces WHERE owner_id = ? ORDER BY created_at ASC LIMIT 1`, [id]))?.id;
    if (!wsId) throw new HttpError("This user has no workspace.", 404);
    const ws = await get<{ id: string; owner_id: string }>(`SELECT id, owner_id FROM workspaces WHERE id = ?`, [wsId]);
    if (!ws || ws.owner_id !== id) throw new HttpError("Workspace does not belong to this user.", 400);
    await run(`UPDATE workspaces SET plan = ?, updated_at = ? WHERE id = ?`, [input.plan, nowIso(), wsId]);
    await run(
      `INSERT INTO subscriptions (id, workspace_id, plan, status, updated_at) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(workspace_id) DO UPDATE SET plan = excluded.plan, status = excluded.status, updated_at = excluded.updated_at`,
      [`sub_${wsId}`, wsId, input.plan, "active", nowIso()]
    );
    if (input.plan === "free") {
      await run(`UPDATE subscriptions SET stripe_subscription_id = NULL, stripe_price_id = NULL, cancel_at_period_end = 0 WHERE workspace_id = ?`, [wsId]);
    }
    await logAudit({ workspaceId: admin.workspace.id, userId: admin.user.id, action: "admin.workspace_plan_changed", entityType: "workspace", entityId: wsId, metadata: { plan: input.plan }, ip: requestIp(req) });
  }
  return ok({ ok: true, message: "User updated." });
});

/** Delete a user account and its workspaces. */
export const DELETE = route(async (req: NextRequest, ctx) => {
  const admin = await requireApiAdmin();
  const { id } = await ctx.params;
  if (id === admin.user.id) throw new HttpError("You cannot delete your own admin account here.", 409, "self_delete");
  const user = await get<{ id: string; email: string }>(`SELECT id, email FROM users WHERE id = ?`, [id]);
  if (!user) throw new HttpError("User not found.", 404, "not_found");
  const owned = await all<{ id: string }>(`SELECT id FROM workspaces WHERE owner_id = ?`, [id]);
  await logAudit({ workspaceId: admin.workspace.id, userId: admin.user.id, action: "admin.user_deleted", entityType: "user", entityId: id, metadata: { email: user.email, workspaces: owned.length }, ip: requestIp(req) });
  await run(`DELETE FROM users WHERE id = ?`, [id]);
  return ok({ ok: true, message: "User deleted." });
});
