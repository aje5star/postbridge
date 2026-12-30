import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { all, get, run, nowIso } from "./db";
import { newId, randomToken, sha256 } from "./crypto";
import { settleWorkspacePlan } from "./early-access";

export const SESSION_COOKIE = "pb_session";
export const WORKSPACE_COOKIE = "pb_workspace";
const SESSION_DAYS = 30;

export type UserRow = {
  id: string;
  email: string;
  email_verified_at: string | null;
  created_at: string;
  last_login_at: string | null;
};

export type ProfileRow = {
  id: string;
  user_id: string;
  full_name: string;
  avatar_url: string | null;
  company: string | null;
  timezone: string;
  theme: "dark" | "light";
  role: "user" | "admin";
  onboarded: number;
};

export type WorkspaceRow = {
  id: string;
  owner_id: string;
  name: string;
  slug: string;
  plan: "free" | "pro";
  created_at: string;
};

export type AuthContext = {
  user: UserRow;
  profile: ProfileRow;
  workspace: WorkspaceRow;
  workspaces: WorkspaceRow[];
  memberRole: string;
};

export function isProduction(): boolean {
  return process.env.NODE_ENV === "production";
}

function cookieOptions(maxAgeSeconds: number) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: isProduction(),
    path: "/",
    maxAge: maxAgeSeconds,
  };
}

export async function createSession(userId: string, meta?: { userAgent?: string; ip?: string }) {
  const token = randomToken(32);
  const expires = new Date(Date.now() + SESSION_DAYS * 24 * 3600 * 1000).toISOString();
  await run(
    `INSERT INTO sessions (id, user_id, token_hash, user_agent, ip, expires_at, last_seen_at) VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [newId("ses"), userId, sha256(token), meta?.userAgent?.slice(0, 300) ?? null, meta?.ip ?? null, expires, nowIso()]
  );
  const store = await cookies();
  store.set(SESSION_COOKIE, token, cookieOptions(SESSION_DAYS * 24 * 3600));
  return token;
}

export async function destroyCurrentSession() {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (token) {
    await run(`UPDATE sessions SET revoked_at = ? WHERE token_hash = ?`, [nowIso(), sha256(token)]);
  }
  store.set(SESSION_COOKIE, "", { ...cookieOptions(0), maxAge: 0 });
  store.set(WORKSPACE_COOKIE, "", { ...cookieOptions(0), maxAge: 0 });
}

export async function revokeAllSessions(userId: string) {
  await run(`UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL`, [nowIso(), userId]);
}

async function activeWorkspaceFor(userId: string, requestedId?: string | null): Promise<{ current: WorkspaceRow; workspaces: WorkspaceRow[]; memberRole: string } | null> {
  const workspaces = await all<WorkspaceRow & { member_role: string }>(
    `SELECT w.id, w.owner_id, w.name, w.slug, w.plan, w.created_at, wm.role AS member_role
       FROM workspaces w
       JOIN workspace_members wm ON wm.workspace_id = w.id
      WHERE wm.user_id = ?
      ORDER BY CASE WHEN w.owner_id = ? THEN 0 ELSE 1 END, w.created_at ASC`,
    [userId, userId]
  );
  if (workspaces.length === 0) return null;
  const chosen = workspaces.find((w) => w.id === requestedId) ?? workspaces[0];
  const { member_role, ...ws } = chosen;
  return {
    current: ws as WorkspaceRow,
    workspaces: workspaces.map(({ member_role: _m, ...w }) => w as WorkspaceRow),
    memberRole: member_role,
  };
}

/** Returns the signed-in user with their active workspace, or null. Cached per request. */
export const getAuth = cache(async (): Promise<AuthContext | null> => {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (!token) return null;

  const session = await get<{ id: string; user_id: string; expires_at: string }>(
    `SELECT id, user_id, expires_at FROM sessions WHERE token_hash = ? AND revoked_at IS NULL`,
    [sha256(token)]
  );
  if (!session) return null;
  if (new Date(session.expires_at).getTime() < Date.now()) {
    await run(`UPDATE sessions SET revoked_at = ? WHERE id = ?`, [nowIso(), session.id]);
    return null;
  }

  const user = await get<UserRow>(
    `SELECT id, email, email_verified_at, created_at, last_login_at FROM users WHERE id = ?`,
    [session.user_id]
  );
  if (!user) return null;
  if (!user.email_verified_at) return null;

  const profile = await get<ProfileRow>(
    `SELECT id, user_id, full_name, avatar_url, company, timezone, theme, role, onboarded FROM profiles WHERE user_id = ?`,
    [user.id]
  );
  if (!profile) return null;

  const requestedWs = store.get(WORKSPACE_COOKIE)?.value ?? null;
  const ws = await activeWorkspaceFor(user.id, requestedWs);
  if (!ws) return null;

  // An ended free Pro period moves the workspace back to Free before the plan is used.
  const effectivePlan = await settleWorkspacePlan(ws.current.id, ws.current.plan);
  if (effectivePlan !== ws.current.plan) {
    ws.current.plan = effectivePlan;
    const listed = ws.workspaces.find((w) => w.id === ws.current.id);
    if (listed) listed.plan = effectivePlan;
  }

  await run(`UPDATE sessions SET last_seen_at = ? WHERE id = ?`, [nowIso(), session.id]);

  return {
    user,
    profile,
    workspace: ws.current,
    workspaces: ws.workspaces,
    memberRole: ws.memberRole,
  };
});

export async function requireAuth(nextPath?: string): Promise<AuthContext> {
  const auth = await getAuth();
  if (!auth) {
    redirect(nextPath ? `/login?next=${encodeURIComponent(nextPath)}` : "/login");
  }
  return auth;
}

export async function requireAdmin(): Promise<AuthContext> {
  const auth = await getAuth();
  if (!auth) redirect("/login?next=/admin");
  if (auth.profile.role !== "admin") redirect("/dashboard?error=admin_only");
  return auth;
}

export function getClientIp(h?: Headers): string {
  const hdrs = h;
  if (!hdrs) return "unknown";
  const xff = hdrs.get("x-forwarded-for");
  if (xff) return xff.split(",")[0].trim();
  return hdrs.get("x-real-ip") ?? "local";
}

export async function requestMeta(): Promise<{ ip: string; userAgent: string }> {
  const h = await headers();
  return { ip: getClientIp(h), userAgent: h.get("user-agent") ?? "unknown" };
}
