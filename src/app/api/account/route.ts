import { NextRequest } from "next/server";
import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import { route, readJson, ok, HttpError, requireApiAuth, requestIp } from "@/lib/http";
import { profileSchema, changePasswordSchema } from "@/lib/validation";
import { verifyPassword, hashPassword } from "@/lib/crypto";
import { all, get, run, nowIso, mediaDir } from "@/lib/db";
import { destroyCurrentSession, requestMeta } from "@/lib/auth";
import { deleteMediaFile, readMediaFile } from "@/lib/media";
import { logAudit } from "@/lib/audit";
import { rateLimit, tooManyRequests } from "@/lib/rate-limit";

/** Update profile. */
export const PATCH = route(async (req: NextRequest) => {
  const auth = await requireApiAuth();
  const input = await readJson(req, profileSchema.partial());
  const current = get<{ full_name: string; company: string | null; timezone: string; theme: string }>(
    `SELECT full_name, company, timezone, theme FROM profiles WHERE user_id = ?`,
    [auth.user.id]
  );
  if (!current) throw new HttpError("Profile not found.", 404);
  run(`UPDATE profiles SET full_name = ?, company = ?, timezone = ?, theme = ?, updated_at = ? WHERE user_id = ?`, [
    input.fullName ?? current.full_name,
    input.company ?? current.company ?? "",
    input.timezone ?? current.timezone,
    input.theme ?? current.theme,
    nowIso(),
    auth.user.id,
  ]);
  logAudit({ workspaceId: auth.workspace.id, userId: auth.user.id, action: "profile.updated", entityType: "profile", entityId: auth.user.id, ip: requestIp(req) });
  return ok({ ok: true, message: "Profile saved." });
});

/** Change password. */
export async function POST(req: NextRequest) {
  try {
    const auth = await requireApiAuth();
    const ip = requestIp(req);
    const limit = rateLimit(`password:${auth.user.id}`, 5, 15 * 60 * 1000);
    if (!limit.ok) return tooManyRequests(limit.retryAfterSeconds);
    const input = await readJson(req, changePasswordSchema);
    const user = get<{ password_hash: string }>(`SELECT password_hash FROM users WHERE id = ?`, [auth.user.id]);
    if (!user || !verifyPassword(input.currentPassword, user.password_hash)) {
      throw new HttpError("Your current password is incorrect.", 400, "bad_password");
    }
    run(`UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?`, [hashPassword(input.newPassword), nowIso(), auth.user.id]);
    const { cookies } = await import("next/headers");
    const { sha256 } = await import("@/lib/crypto");
    const currentToken = (await cookies()).get("pb_session")?.value ?? "";
    run(`UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL AND token_hash <> ?`, [nowIso(), auth.user.id, sha256(currentToken)]);
    logAudit({ workspaceId: auth.workspace.id, userId: auth.user.id, action: "auth.password_changed", entityType: "user", entityId: auth.user.id, ip });
    return ok({ ok: true, message: "Password updated." });
  } catch (e: any) {
    if (e instanceof HttpError) return ok({ error: e.message, code: e.code }, e.status);
    throw e;
  }
}

const deleteSchema = z.object({ password: z.string().min(1, "Enter your password to confirm."), confirm: z.literal("DELETE") });

/** Permanently delete the account and every workspace owned by the user. */
export const DELETE = route(async (req: NextRequest) => {
  const auth = await requireApiAuth();
  const input = await readJson(req, deleteSchema);
  const user = get<{ password_hash: string }>(`SELECT password_hash FROM users WHERE id = ?`, [auth.user.id]);
  if (!user || !verifyPassword(input.password, user.password_hash)) {
    throw new HttpError("Password is incorrect. Account was not deleted.", 400, "bad_password");
  }
  const owned = all<{ id: string }>(`SELECT id FROM workspaces WHERE owner_id = ?`, [auth.user.id]);
  const mediaFiles = all<{ storage_path: string }>(
    `SELECT m.storage_path FROM media_assets m JOIN workspaces w ON w.id = m.workspace_id WHERE w.owner_id = ?`,
    [auth.user.id]
  );
  logAudit({ userId: auth.user.id, action: "account.deleted", entityType: "user", entityId: auth.user.id, ip: requestIp(req), metadata: { email: auth.user.email } });
  run(`DELETE FROM users WHERE id = ?`, [auth.user.id]);
  for (const f of mediaFiles) deleteMediaFile(f.storage_path);
  for (const w of owned) {
    const dir = path.join(mediaDir(), w.id);
    try {
      fs.rmSync(dir, { recursive: true, force: true });
    } catch {
      /* ignore */
    }
  }
  await destroyCurrentSession();
  return ok({ ok: true, message: "Your account and all of its data were deleted.", redirectTo: "/" });
});
