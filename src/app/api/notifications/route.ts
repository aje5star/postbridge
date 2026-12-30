import { NextRequest } from "next/server";
import { route, ok, requireApiAuth } from "@/lib/http";
import { all, run, nowIso } from "@/lib/db";

export const GET = route(async (_req: NextRequest) => {
  const auth = await requireApiAuth();
  const notifications = await all<any>(
    `SELECT id, type, title, body, link, read_at, created_at FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 30`,
    [auth.user.id]
  );
  const unread = notifications.filter((n) => !n.read_at).length;
  return ok({ notifications, unread });
});

/** Mark all notifications as read. */
export const POST = route(async (_req: NextRequest) => {
  const auth = await requireApiAuth();
  await run(`UPDATE notifications SET read_at = ? WHERE user_id = ? AND read_at IS NULL`, [nowIso(), auth.user.id]);
  return ok({ ok: true });
});
