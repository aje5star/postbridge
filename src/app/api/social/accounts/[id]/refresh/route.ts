import { NextRequest } from "next/server";
import { route, ok, HttpError, requireApiAuth } from "@/lib/http";
import { run, nowIso } from "@/lib/db";
import { getAdapter } from "@/lib/publishers/registry";
import { toConnectedAccount, loadSocialAccount } from "@/lib/publishing/engine";
import { encryptToken, redactSensitive } from "@/lib/crypto";
import { logAudit } from "@/lib/audit";

/** Refresh a token using the platform's refresh grant (where supported). */
export const POST = route(async (_req: NextRequest, ctx) => {
  const auth = await requireApiAuth();
  const { id } = await ctx.params;
  const row = await loadSocialAccount(id);
  if (!row || row.workspace_id !== auth.workspace.id) throw new HttpError("Account not found.", 404, "not_found");
  if (row.status === "disconnected") throw new HttpError("This account is disconnected. Reconnect it first.", 409, "disconnected");
  const adapter = getAdapter(row.platform as any);
  const account = toConnectedAccount(row);
  try {
    const refreshed = await adapter.refreshToken(account);
    if (!refreshed) {
      return ok({ ok: false, code: "not_supported", message: `${adapter.displayName} does not provide a token refresh for this connection type. Reconnect the account when it expires.` }, 200);
    }
    await run(
      `UPDATE social_accounts SET access_token_enc = ?, refresh_token_enc = ?, token_expires_at = ?, last_refreshed_at = ?, status = 'connected', status_error = NULL, updated_at = ? WHERE id = ?`,
      [encryptToken(refreshed.accessToken), refreshed.refreshToken ? encryptToken(refreshed.refreshToken) : null, refreshed.expiresAt ?? null, nowIso(), nowIso(), id]
    );
    await logAudit({ workspaceId: auth.workspace.id, userId: auth.user.id, action: "social.token_refreshed", entityType: "social_account", entityId: id, metadata: { platform: row.platform } });
    return ok({ ok: true, message: "Access token refreshed.", expiresAt: refreshed.expiresAt ?? null });
  } catch (e: any) {
    const message = redactSensitive(String(e?.message ?? "Refresh failed."));
    await run(`UPDATE social_accounts SET status = 'needs_reauth', status_error = ?, updated_at = ? WHERE id = ?`, [message.slice(0, 500), nowIso(), id]);
    return ok({ ok: false, code: e?.code ?? "refresh_failed", message }, 200);
  }
});
