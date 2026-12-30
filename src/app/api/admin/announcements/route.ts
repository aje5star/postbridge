import { NextRequest } from "next/server";
import { z } from "zod";
import { route, readJson, ok, requireApiAdmin, requestIp } from "@/lib/http";
import { all, run, nowIso } from "@/lib/db";
import { newId } from "@/lib/crypto";
import { logAudit } from "@/lib/audit";

const schema = z.object({
  title: z.string().trim().min(2, "Add a title.").max(120),
  body: z.string().trim().min(2, "Add a message.").max(600),
  level: z.enum(["info", "warning", "success"]).optional().default("info"),
  isPublished: z.boolean().optional().default(true),
});

export const GET = route(async () => {
  await requireApiAdmin();
  const announcements = await all<any>(`SELECT * FROM announcements ORDER BY created_at DESC LIMIT 50`);
  return ok({ announcements });
});

export const POST = route(async (req: NextRequest) => {
  const admin = await requireApiAdmin();
  const input = await readJson(req, schema);
  const id = newId("ann");
  await run(`INSERT INTO announcements (id, title, body, level, is_published, created_by) VALUES (?, ?, ?, ?, ?, ?)`, [
    id,
    input.title,
    input.body,
    input.level,
    input.isPublished ? 1 : 0,
    admin.user.id,
  ]);
  await logAudit({ workspaceId: admin.workspace.id, userId: admin.user.id, action: "admin.announcement_created", entityType: "announcement", entityId: id, metadata: { title: input.title }, ip: requestIp(req) });
  return ok({ ok: true, id, message: "Announcement created." }, 201);
});

const patchSchema = z.object({ id: z.string().min(1), isPublished: z.boolean().optional(), title: z.string().trim().min(2).max(120).optional(), body: z.string().trim().min(2).max(600).optional(), level: z.enum(["info", "warning", "success"]).optional() });

export const PATCH = route(async (req: NextRequest) => {
  const admin = await requireApiAdmin();
  const input = await readJson(req, patchSchema);
  const existing = (await all<any>(`SELECT * FROM announcements WHERE id = ?`, [input.id]))[0];
  if (!existing) return ok({ error: "Announcement not found." }, 404);
  await run(`UPDATE announcements SET title = ?, body = ?, level = ?, is_published = ?, updated_at = ? WHERE id = ?`, [
    input.title ?? existing.title,
    input.body ?? existing.body,
    input.level ?? existing.level,
    input.isPublished === undefined ? existing.is_published : input.isPublished ? 1 : 0,
    nowIso(),
    input.id,
  ]);
  await logAudit({ workspaceId: admin.workspace.id, userId: admin.user.id, action: "admin.announcement_updated", entityType: "announcement", entityId: input.id, ip: requestIp(req) });
  return ok({ ok: true, message: "Announcement updated." });
});

export const DELETE = route(async (req: NextRequest) => {
  const admin = await requireApiAdmin();
  const id = req.nextUrl.searchParams.get("id") ?? "";
  await run(`DELETE FROM announcements WHERE id = ?`, [id]);
  await logAudit({ workspaceId: admin.workspace.id, userId: admin.user.id, action: "admin.announcement_deleted", entityType: "announcement", entityId: id, ip: requestIp(req) });
  return ok({ ok: true, message: "Announcement deleted." });
});
