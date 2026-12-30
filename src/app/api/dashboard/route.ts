import { NextRequest } from "next/server";
import { route, ok, requireApiAuth } from "@/lib/http";
import { getDashboardStats, getWorkspaceUsage } from "@/lib/entitlements";
import { listPosts, recentActivity } from "@/lib/posts";
import { listSocialAccounts, tokenState } from "@/lib/social";
import { all } from "@/lib/db";
import { platformLabel } from "@/lib/platforms";

/** Everything the Overview page needs, scoped to the caller's workspace. */
export const GET = route(async (_req: NextRequest) => {
  const auth = await requireApiAuth();
  const ws = auth.workspace.id;
  const stats = await getDashboardStats(ws);
  const usage = await getWorkspaceUsage(ws);
  const accounts = (await listSocialAccounts(ws, false)).map((a) => ({
    id: a.id,
    platform: a.platform,
    platformName: platformLabel(a.platform),
    accountName: a.account_name,
    accountHandle: a.account_handle,
    status: a.status,
    tokenState: tokenState(a),
    tokenExpiresAt: a.token_expires_at,
  }));
  const [upcoming, recent, activity, unreadRows, failedDestinations] = await Promise.all([
    listPosts(ws, { destinationStatus: "scheduled", limit: 5 }),
    listPosts(ws, { limit: 5 }),
    recentActivity(ws, 10),
    all<{ c: number }>(`SELECT COUNT(*) AS c FROM notifications WHERE user_id = ? AND read_at IS NULL`, [auth.user.id]),
    all<any>(
    `SELECT d.id, d.platform, d.error_message, d.error_code, d.updated_at, s.account_name
       FROM post_destinations d LEFT JOIN social_accounts s ON s.id = d.social_account_id
      WHERE d.workspace_id = ? AND d.status = 'failed' ORDER BY d.updated_at DESC LIMIT 5`,
      [ws]
    ),
  ]);
  const unread = Number(unreadRows[0]?.c ?? 0);
  return ok({
    workspace: { id: auth.workspace.id, name: auth.workspace.name, plan: auth.workspace.plan },
    user: { email: auth.user.email, fullName: auth.profile.full_name, role: auth.profile.role },
    stats,
    usage,
    accounts,
    upcoming,
    recent,
    activity,
    unread,
    failedDestinations,
  });
});
