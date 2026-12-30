import { NextRequest } from "next/server";
import { route, ok, requireApiAdmin } from "@/lib/http";
import { all } from "@/lib/db";
import { platformLabel } from "@/lib/platforms";

/** Failed destinations and recent failed publishing attempts across all workspaces. */
export const GET = route(async (_req: NextRequest) => {
  await requireApiAdmin();
  const failedDestinations = (await all<any>(
    `SELECT d.id, d.workspace_id, w.name AS workspace_name, d.platform, d.status, d.error_message, d.error_code, d.attempt_count, d.updated_at,
            s.account_name, p.title AS post_title, p.id AS post_id
       FROM post_destinations d
       LEFT JOIN workspaces w ON w.id = d.workspace_id
       LEFT JOIN social_accounts s ON s.id = d.social_account_id
       LEFT JOIN posts p ON p.id = d.post_id
      WHERE d.status = 'failed' ORDER BY d.updated_at DESC LIMIT 100`
  )).map((r) => ({ ...r, platformName: platformLabel(r.platform) }));

  const attempts = (await all<any>(
    `SELECT a.id, a.workspace_id, a.destination_id, a.attempt_number, a.status, a.error_message, a.started_at, a.finished_at, a.duration_ms,
            d.platform, d.post_id, w.name AS workspace_name
       FROM publishing_attempts a
       LEFT JOIN post_destinations d ON d.id = a.destination_id
       LEFT JOIN workspaces w ON w.id = a.workspace_id
      WHERE a.status = 'failed' ORDER BY a.started_at DESC LIMIT 100`
  )).map((r) => ({ ...r, platformName: platformLabel(r.platform) }));
  return ok({ failedDestinations, attempts });
});
