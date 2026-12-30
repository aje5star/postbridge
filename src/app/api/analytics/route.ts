import { NextRequest } from "next/server";
import { route, ok, requireApiAuth } from "@/lib/http";
import { all, get } from "@/lib/db";
import { getWorkspaceUsage } from "@/lib/entitlements";
import { platformLabel } from "@/lib/platforms";

/** Workspace analytics: platform breakdown, status totals, daily volume, success rate, recent attempts. */
export const GET = route(async (_req: NextRequest) => {
  const auth = await requireApiAuth();
  const ws = auth.workspace.id;
  const usage = await getWorkspaceUsage(ws);
  const advanced = usage.plan.advancedAnalytics;

  const byPlatform = (await all<any>(
    `SELECT platform,
            SUM(CASE WHEN status = 'published' THEN 1 ELSE 0 END) AS published,
            SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) AS failed,
            SUM(CASE WHEN status IN ('scheduled','pending','processing') THEN 1 ELSE 0 END) AS active,
            SUM(CASE WHEN status = 'draft' THEN 1 ELSE 0 END) AS drafts
       FROM post_destinations WHERE workspace_id = ? GROUP BY platform ORDER BY published DESC`,
    [ws]
  )).map((r) => ({
    platform: r.platform,
    name: platformLabel(r.platform),
    published: Number(r.published ?? 0),
    failed: Number(r.failed ?? 0),
    active: Number(r.active ?? 0),
    drafts: Number(r.drafts ?? 0),
  }));

  const totals = await get<any>(
    `SELECT COUNT(*) AS total,
            SUM(CASE WHEN status = 'published' THEN 1 ELSE 0 END) AS published,
            SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) AS failed
       FROM post_destinations WHERE workspace_id = ?`,
    [ws]
  );

  const days = advanced ? 30 : 7;
  const daily = (await all<any>(
    `SELECT substr(COALESCE(published_at, updated_at), 1, 10) AS day,
            SUM(CASE WHEN status = 'published' THEN 1 ELSE 0 END) AS published,
            SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) AS failed
       FROM post_destinations
      WHERE workspace_id = ? AND COALESCE(published_at, updated_at) >= ?
      GROUP BY day ORDER BY day ASC`,
    [ws, new Date(Date.now() - days * 86400000).toISOString()]
  )).map((r) => ({ day: r.day, published: Number(r.published ?? 0), failed: Number(r.failed ?? 0) }));

  const bestHours = advanced
    ? (await all<any>(
        `SELECT substr(published_at, 12, 2) AS hour, COUNT(*) AS c FROM post_destinations
          WHERE workspace_id = ? AND status = 'published' AND published_at IS NOT NULL GROUP BY hour ORDER BY c DESC LIMIT 3`,
        [ws]
      )).map((r) => ({ hour: Number(r.hour), count: Number(r.c) }))
    : [];

  const attempts = await all<any>(
    `SELECT a.id, a.destination_id, a.attempt_number, a.status, a.error_message, a.started_at, a.finished_at, a.duration_ms, d.platform, s.account_name
       FROM publishing_attempts a
       LEFT JOIN post_destinations d ON d.id = a.destination_id
       LEFT JOIN social_accounts s ON s.id = d.social_account_id
      WHERE a.workspace_id = ? ORDER BY a.started_at DESC LIMIT 12`,
    [ws]
  );

  const total = Number(totals?.total ?? 0);
  const published = Number(totals?.published ?? 0);
  const failed = Number(totals?.failed ?? 0);
  const finished = published + failed;

  return ok({
    advanced,
    plan: usage.planKey,
    byPlatform,
    daily,
    days,
    bestHours,
    totals: { total, published, failed, active: total - published - failed, successRate: finished > 0 ? Math.round((published / finished) * 100) : null },
    monthly: usage.publishes,
    attempts,
  });
});
