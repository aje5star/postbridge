import { all, get, run, nowIso } from "./db";
import { hashPassword, newId, randomToken, sha256, verifyPassword } from "./crypto";
import { sendMail, isEmailConfigured } from "./mail";
import { appBaseUrl } from "./media";
import { logAudit } from "./audit";
import { HttpError } from "./http";
import { getPlan } from "./entitlements";
import { grantEarlyAccessIfAvailable, settleWorkspacePlan } from "./early-access";

export function slugify(input: string): string {
  const base = input
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  return base || "workspace";
}

export async function uniqueSlug(name: string): Promise<string> {
  const base = slugify(name);
  for (let i = 0; i < 8; i++) {
    const candidate = i === 0 ? base : `${base}-${randomToken(3).toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 4)}`;
    const exists = await get<{ id: string }>(`SELECT id FROM workspaces WHERE slug = ?`, [candidate]);
    if (!exists) return candidate;
  }
  return `${base}-${Date.now().toString(36)}`;
}

export async function createWorkspaceForUser(params: { userId: string; name: string }): Promise<{ id: string; name: string; slug: string }> {
  const id = newId("ws");
  const slug = await uniqueSlug(params.name);
  const name = params.name.trim() || "Personal workspace";
  await run(`INSERT INTO workspaces (id, owner_id, name, slug, plan) VALUES (?, ?, ?, ?, 'free')`, [id, params.userId, name, slug]);
  await run(`INSERT INTO workspace_members (id, workspace_id, user_id, role) VALUES (?, ?, ?, 'owner')`, [newId("wm"), id, params.userId]);
  await run(`INSERT INTO subscriptions (id, workspace_id, plan, status) VALUES (?, ?, 'free', 'active')`, [newId("sub"), id]);
  return { id, name, slug };
}

export async function createUserAccount(input: { fullName: string; email: string; password: string; workspaceName?: string }) {
  const email = input.email.trim().toLowerCase();
  const existing = await get<{ id: string }>(`SELECT id FROM users WHERE email = ?`, [email]);
  if (existing) throw new HttpError("An account with this email already exists. Try logging in instead.", 409, "email_taken");

  const userId = newId("usr");
  const wsName = (input.workspaceName ?? "").trim() || `${input.fullName.split(" ")[0] || "Personal"}'s workspace`;
  await run(`INSERT INTO users (id, email, password_hash, terms_accepted_at) VALUES (?, ?, ?, ?)`, [userId, email, hashPassword(input.password), nowIso()]);
  await run(`INSERT INTO profiles (id, user_id, full_name, role) VALUES (?, ?, ?, 'user')`, [userId, userId, input.fullName.trim()]);
  const workspace = await createWorkspaceForUser({ userId, name: wsName });
  // Early access: the first 100 accounts get Pro free for 2 months.
  const earlyAccess = await grantEarlyAccessIfAvailable(workspace.id);

  return { userId, workspace, earlyAccess };
}

export async function issueEmailVerification(userId: string, email: string) {
  const token = randomToken(32);
  const expires = new Date(Date.now() + 24 * 3600 * 1000).toISOString();
  await run(`UPDATE auth_tokens SET used_at = ? WHERE user_id = ? AND type = 'email_verify' AND used_at IS NULL`, [nowIso(), userId]);
  await run(`INSERT INTO auth_tokens (id, user_id, type, token_hash, expires_at) VALUES (?, ?, 'email_verify', ?, ?)`, [newId("tok"), userId, sha256(token), expires]);
  const path = `/verify-email?token=${token}`;
  const url = `${appBaseUrl()}${path}`;
  const mail = await sendMail({
    to: email,
    subject: "Verify your PostBridge email",
    text: `Welcome to PostBridge!\n\nConfirm your email address to activate your account:\n${url}\n\nThis link expires in 24 hours. If you did not create this account, you can ignore this email.`,
  });
  return { path, url, delivered: mail.delivered, emailConfigured: isEmailConfigured() };
}

export async function verifyEmailToken(token: string): Promise<{ ok: true; userId: string }> {
  const row = await get<{ id: string; user_id: string; expires_at: string; used_at: string | null }>(
    `SELECT id, user_id, expires_at, used_at FROM auth_tokens WHERE token_hash = ? AND type = 'email_verify'`,
    [sha256(token)]
  );
  if (!row || row.used_at || new Date(row.expires_at).getTime() < Date.now()) {
    throw new HttpError("This verification link is invalid or has expired. Request a new one.", 400, "invalid_token");
  }
  const now = nowIso();
  await run(`UPDATE auth_tokens SET used_at = ? WHERE id = ?`, [now, row.id]);
  await run(`UPDATE users SET email_verified_at = COALESCE(email_verified_at, ?), updated_at = ? WHERE id = ?`, [now, now, row.user_id]);
  await run(
    `INSERT INTO notifications (id, user_id, workspace_id, type, title, body, link)
     SELECT ?, ?, w.id, 'welcome', 'Welcome to PostBridge', 'Verify your email is done. Connect a social account and publish your first post.', '/dashboard/accounts'
       FROM workspaces w WHERE w.owner_id = ? LIMIT 1`,
    [newId("ntf"), row.user_id, row.user_id]
  );
  return { ok: true, userId: row.user_id };
}

export async function issuePasswordReset(email: string) {
  const user = await get<{ id: string; email: string }>(`SELECT id, email FROM users WHERE email = ?`, [email.trim().toLowerCase()]);
  if (!user) return { sent: false as const };
  const token = randomToken(32);
  const expires = new Date(Date.now() + 60 * 60 * 1000).toISOString();
  await run(`UPDATE auth_tokens SET used_at = ? WHERE user_id = ? AND type = 'password_reset' AND used_at IS NULL`, [nowIso(), user.id]);
  await run(`INSERT INTO auth_tokens (id, user_id, type, token_hash, expires_at) VALUES (?, ?, 'password_reset', ?, ?)`, [newId("tok"), user.id, sha256(token), expires]);
  const path = `/reset-password?token=${token}`;
  const url = `${appBaseUrl()}${path}`;
  const mail = await sendMail({
    to: user.email,
    subject: "Reset your PostBridge password",
    text: `We received a request to reset your PostBridge password.\n\nChoose a new password here:\n${url}\n\nThis link expires in 1 hour. If you did not request this, ignore this email.`,
  });
  return { sent: true as const, path, url, delivered: mail.delivered, emailConfigured: isEmailConfigured() };
}

export async function resetPasswordWithToken(token: string, newPassword: string): Promise<{ userId: string }> {
  const row = await get<{ id: string; user_id: string; expires_at: string; used_at: string | null }>(
    `SELECT id, user_id, expires_at, used_at FROM auth_tokens WHERE token_hash = ? AND type = 'password_reset'`,
    [sha256(token)]
  );
  if (!row || row.used_at || new Date(row.expires_at).getTime() < Date.now()) {
    throw new HttpError("This reset link is invalid or has expired. Request a new one.", 400, "invalid_token");
  }
  const now = nowIso();
  await run(`UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?`, [hashPassword(newPassword), now, row.user_id]);
  await run(`UPDATE auth_tokens SET used_at = ? WHERE id = ?`, [now, row.id]);
  await run(`UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL`, [now, row.user_id]);
  await logAudit({ userId: row.user_id, action: "auth.password_reset", entityType: "user", entityId: row.user_id });
  return { userId: row.user_id };
}

export async function authenticate(email: string, password: string): Promise<{ ok: true; userId: string } | { ok: false; reason: "invalid" | "unverified" }> {
  const user = await get<{ id: string; password_hash: string; email_verified_at: string | null }>(
    `SELECT id, password_hash, email_verified_at FROM users WHERE email = ?`,
    [email.trim().toLowerCase()]
  );
  if (!user) {
    // constant-ish work factor to reduce user enumeration through timing
    verifyPassword(password, hashPassword("invalid-password-placeholder"));
    return { ok: false, reason: "invalid" };
  }
  if (!verifyPassword(password, user.password_hash)) return { ok: false, reason: "invalid" };
  if (!user.email_verified_at) return { ok: false, reason: "unverified" };
  return { ok: true, userId: user.id };
}

export async function checkWorkspaceLimit(userId: string): Promise<{ ok: boolean; message?: string }> {
  const workspaces = await all<{ id: string; plan: string }>(`SELECT id, plan FROM workspaces WHERE owner_id = ?`, [userId]);
  const count = Number((await get<{ c: number }>(`SELECT COUNT(*) AS c FROM workspaces WHERE owner_id = ?`, [userId]))?.c ?? 0);
  // the limit comes from the highest plan the user owns (Pro unlocks more workspaces)
  let hasPro = false;
  for (const w of workspaces) {
    if (w.plan !== "pro") continue;
    if ((await settleWorkspacePlan(w.id, "pro")) === "pro") {
      hasPro = true;
      break;
    }
  }
  const planKey = hasPro ? "pro" : "free";
  const plan = await getPlan(planKey);
  if (count >= plan.maxWorkspaces) {
    return { ok: false, message: `Your ${plan.name} plan allows ${plan.maxWorkspaces} workspace${plan.maxWorkspaces === 1 ? "" : "s"}. Upgrade to Pro to create more.` };
  }
  return { ok: true };
}
