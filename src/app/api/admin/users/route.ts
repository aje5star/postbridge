import { NextRequest } from "next/server";
import { route, ok, requireApiAdmin, HttpError } from "@/lib/http";
import { all, get } from "@/lib/db";
import { rateLimit, tooManyRequests } from "@/lib/rate-limit";

export const GET = route(async (req: NextRequest) => {
  const admin = await requireApiAdmin();
  const q = (req.nextUrl.searchParams.get("q") ?? "").trim().slice(0, 80);
  const like = `%${q}%`;
  const users = await all<any>(
    `SELECT u.id, u.email, u.email_verified_at, u.terms_accepted_at, u.last_login_at, u.created_at,
            p.full_name, p.role, p.theme,
            (SELECT w.id FROM workspaces w WHERE w.owner_id = u.id ORDER BY w.created_at ASC LIMIT 1) AS workspace_id,
            (SELECT w.name FROM workspaces w WHERE w.owner_id = u.id ORDER BY w.created_at ASC LIMIT 1) AS workspace_name,
            (SELECT w.plan FROM workspaces w WHERE w.owner_id = u.id ORDER BY w.created_at ASC LIMIT 1) AS plan,
            (SELECT s.status FROM subscriptions s JOIN workspaces w ON w.id = s.workspace_id WHERE w.owner_id = u.id ORDER BY w.created_at ASC LIMIT 1) AS subscription_status,
            (SELECT COUNT(*) FROM workspaces w WHERE w.owner_id = u.id) AS workspace_count,
            (SELECT COUNT(*) FROM posts p2 JOIN workspaces w ON w.id = p2.workspace_id WHERE w.owner_id = u.id) AS post_count
       FROM users u LEFT JOIN profiles p ON p.user_id = u.id
      ${q ? "WHERE u.email LIKE ? OR p.full_name LIKE ?" : ""}
      ORDER BY u.created_at DESC LIMIT 200`,
    q ? [like, like] : []
  );
  const count = async (sql: string, params: unknown[] = []) => Number((await get<{ c: number }>(sql, params))?.c ?? 0);
  const [totalUsers, verifiedUsers, proWorkspaces, workspaces, posts, published, failed, activeSubscriptions] = await Promise.all([
    count(`SELECT COUNT(*) AS c FROM users`),
    count(`SELECT COUNT(*) AS c FROM users WHERE email_verified_at IS NOT NULL`),
    count(`SELECT COUNT(*) AS c FROM workspaces WHERE plan = 'pro'`),
    count(`SELECT COUNT(*) AS c FROM workspaces`),
    count(`SELECT COUNT(*) AS c FROM posts`),
    count(`SELECT COUNT(*) AS c FROM post_destinations WHERE status = 'published'`),
    count(`SELECT COUNT(*) AS c FROM post_destinations WHERE status = 'failed'`),
    count(`SELECT COUNT(*) AS c FROM subscriptions WHERE plan = 'pro' AND status IN ('active','trialing')`),
  ]);
  const stats = { totalUsers, verifiedUsers, proWorkspaces, workspaces, posts, published, failed, activeSubscriptions };
  void admin;
  void rateLimit;
  void tooManyRequests;
  void HttpError;
  return ok({ users, stats });
});
