import { NextRequest } from "next/server";
import { route, ok, requireApiAdmin } from "@/lib/http";
import { all, get } from "@/lib/db";

/** Application usage: monthly publishing actions, AI generations, uploads, contact messages. */
export const GET = route(async (_req: NextRequest) => {
  await requireApiAdmin();
  const monthStart = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), 1)).toISOString();
  const usage = await all<any>(
    `SELECT event_type, COUNT(*) AS events, COALESCE(SUM(quantity), 0) AS quantity FROM usage_events WHERE created_at >= ? GROUP BY event_type ORDER BY event_type`,
    [monthStart]
  );
  const byWorkspace = await all<any>(
    `SELECT w.id, w.name, w.plan, o.email AS owner_email,
            (SELECT COUNT(*) FROM post_destinations d WHERE d.workspace_id = w.id AND d.status = 'published' AND d.published_at >= ?) AS published_this_month,
            (SELECT COUNT(*) FROM social_accounts s WHERE s.workspace_id = w.id AND s.status <> 'disconnected') AS social_accounts,
            (SELECT COUNT(*) FROM posts p WHERE p.workspace_id = w.id) AS posts
       FROM workspaces w LEFT JOIN users o ON o.id = w.owner_id ORDER BY published_this_month DESC LIMIT 50`,
    [monthStart]
  );
  const count = async (sql: string, params: unknown[] = []) => Number((await get<{ c: number }>(sql, params))?.c ?? 0);
  const [workspaces, accountsConnected, jobsPending, failedThisMonth, aiGenerationsThisMonth, uploadsThisMonth] = await Promise.all([
    count(`SELECT COUNT(*) AS c FROM workspaces`),
    count(`SELECT COUNT(*) AS c FROM social_accounts WHERE status <> 'disconnected'`),
    count(`SELECT COUNT(*) AS c FROM publishing_jobs WHERE status IN ('scheduled','queued','processing')`),
    count(`SELECT COUNT(*) AS c FROM publishing_attempts WHERE status = 'failed' AND started_at >= ?`, [monthStart]),
    count(`SELECT COALESCE(SUM(quantity),0) AS c FROM usage_events WHERE event_type = 'ai_generate' AND created_at >= ?`, [monthStart]),
    count(`SELECT COUNT(*) AS c FROM media_assets WHERE created_at >= ? AND deleted_at IS NULL`, [monthStart]),
  ]);
  const totals = { workspaces, accountsConnected, jobsPending, failedThisMonth, aiGenerationsThisMonth, uploadsThisMonth };
  const contactMessages = await all<any>(`SELECT id, name, email, subject, message, handled_at, created_at FROM contact_messages ORDER BY created_at DESC LIMIT 50`);
  return ok({ monthStart, usage, byWorkspace, totals, contactMessages });
});
