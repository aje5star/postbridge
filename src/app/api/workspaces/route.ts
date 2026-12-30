import { NextRequest } from "next/server";
import { route, readJson, ok, HttpError, requireApiAuth, requestIp } from "@/lib/http";
import { workspaceSchema } from "@/lib/validation";
import { all, get, run, nowIso } from "@/lib/db";
import { newId } from "@/lib/crypto";
import { checkWorkspaceLimit, uniqueSlug } from "@/lib/accounts";
import { logAudit } from "@/lib/audit";
import { deleteMediaFile, deleteWorkspaceMediaFiles } from "@/lib/media";

export const GET = route(async () => {
  const auth = await requireApiAuth();
  return ok({ workspaces: auth.workspaces, currentWorkspaceId: auth.workspace.id });
});

/** Create a new private workspace owned by the signed-in user. */
export const POST = route(async (req: NextRequest) => {
  const auth = await requireApiAuth();
  const input = await readJson(req, workspaceSchema);
  const limit = await checkWorkspaceLimit(auth.user.id);
  if (!limit.ok) throw new HttpError(limit.message ?? "Workspace limit reached.", 402, "plan_limit");
  const id = newId("ws");
  const slug = await uniqueSlug(input.name);
  await run(`INSERT INTO workspaces (id, owner_id, name, slug, plan) VALUES (?, ?, ?, ?, 'free')`, [id, auth.user.id, input.name, slug]);
  await run(`INSERT INTO workspace_members (id, workspace_id, user_id, role) VALUES (?, ?, ?, 'owner')`, [newId("wm"), id, auth.user.id]);
  await run(`INSERT INTO subscriptions (id, workspace_id, plan, status) VALUES (?, ?, 'free', 'active')`, [newId("sub"), id]);
  await logAudit({ workspaceId: id, userId: auth.user.id, action: "workspace.created", entityType: "workspace", entityId: id, metadata: { name: input.name }, ip: requestIp(req) });
  return ok({ ok: true, workspace: { id, name: input.name, slug } }, 201);
});

/** Switch active workspace (cookie) — only if the user is a member. */
export const PUT = route(async (req: NextRequest) => {
  const auth = await requireApiAuth();
  const { workspaceId } = await readJson(req, workspaceSchema.pick({ name: true }).extend({ workspaceId: workspaceSchema.shape.name }));
  const member = await get<{ id: string }>(`SELECT id FROM workspaces WHERE id = ? AND id IN (SELECT workspace_id FROM workspace_members WHERE user_id = ?)`, [workspaceId, auth.user.id]);
  if (!member) throw new HttpError("Workspace not found.", 404, "not_found");
  const { cookies } = await import("next/headers");
  (await cookies()).set("pb_workspace", workspaceId, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 60 * 60 * 24 * 30 });
  return ok({ ok: true, workspaceId });
});

/** Rename the active workspace. */
export const PATCH = route(async (req: NextRequest) => {
  const auth = await requireApiAuth();
  const input = await readJson(req, workspaceSchema);
  if (auth.workspace.owner_id !== auth.user.id) throw new HttpError("Only the workspace owner can rename it.", 403, "forbidden");
  await run(`UPDATE workspaces SET name = ?, updated_at = ? WHERE id = ? AND owner_id = ?`, [input.name, nowIso(), auth.workspace.id, auth.user.id]);
  await logAudit({ workspaceId: auth.workspace.id, userId: auth.user.id, action: "workspace.renamed", entityType: "workspace", entityId: auth.workspace.id, metadata: { name: input.name } });
  return ok({ ok: true, message: "Workspace renamed." });
});

/** Delete the active workspace (owner only; the last workspace cannot be deleted). */
export const DELETE = route(async (req: NextRequest) => {
  const auth = await requireApiAuth();
  if (auth.workspace.owner_id !== auth.user.id) throw new HttpError("Only the owner can delete a workspace.", 403, "forbidden");
  const owned = await all<{ id: string }>(`SELECT id FROM workspaces WHERE owner_id = ?`, [auth.user.id]);
  if (owned.length <= 1) throw new HttpError("You cannot delete your only workspace.", 409, "last_workspace");
  const mediaFiles = await all<{ storage_path: string }>(`SELECT storage_path FROM media_assets WHERE workspace_id = ?`, [auth.workspace.id]);
  await logAudit({ userId: auth.user.id, action: "workspace.deleted", entityType: "workspace", entityId: auth.workspace.id, metadata: { name: auth.workspace.name } });
  await run(`DELETE FROM workspaces WHERE id = ? AND owner_id = ?`, [auth.workspace.id, auth.user.id]);
  for (const f of mediaFiles) await deleteMediaFile(f.storage_path).catch(() => undefined);
  await deleteWorkspaceMediaFiles(auth.workspace.id).catch(() => undefined);
  return ok({ ok: true, message: "Workspace deleted." });
});
