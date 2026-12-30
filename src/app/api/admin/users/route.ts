import { NextRequest } from "next/server";
import { route, ok, requireApiAdmin, HttpError } from "@/lib/http";
import { all, get } from "@/lib/db";
import { rateLimit, tooManyRequests } from "@/lib/rate-limit";

export const GET = route(async (req: NextRequest) => {
  const admin = await requireApiAdmin();
  const q = (req.nextUrl.searchParams.get("q") ?? "").trim().slice(0, 80);
  const like = `%${q}%`;
  const users = all<any>(
    `SELECT u.id, u.email, u.email_verified_at, u.last_login_at, u.created_at,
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
  const stats = {
    totalUsers: Number(get<{ c: number }>(`SELECT COUNT(*) AS c FROM users`)?.c ?? 0),
    verifiedUsers: Number(get<{ c: number }>(`SELECT COUNT(*) AS c FROM users WHERE email_verified_at IS NOT NULL`)?.c ?? 0),
    proWorkspaces: Number(get<{ c: number }>(`SELECT COUNT(*) AS c FROM workspaces WHERE plan = 'pro'`)?.c ?? 0),
    workspaces: Number(get<{ c: number }>(`SELECT COUNT(*) AS c FROM workspaces`)?.c ?? 0),
    posts: Number(get<{ c: number }>(`SELECT COUNT(*) AS c FROM posts`)?.c ?? 0),
    published: Number(get<{ c: number }>(`SELECT COUNT(*) AS c FROM post_destinations WHERE status = 'published'`)?.c ?? 0),
    failed: Number(get<{ c: number }>(`SELECT COUNT(*) AS c FROM post_destinations WHERE status = 'failed'`)?.c ?? 0),
    activeSubscriptions: Number(get<{ c: number }>(`SELECT COUNT(*) AS c FROM subscriptions WHERE plan = 'pro' AND status IN ('active','trialing')`)?.c ?? 0),
  };
  void admin;
  return ok({ users, stats });
});
