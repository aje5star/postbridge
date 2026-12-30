import { NextRequest } from "next/server";
import { route, ok, HttpError, requireApiAuth } from "@/lib/http";
import { run, nowIso, parseJson } from "@/lib/db";
import { getAdapter } from "@/lib/publishers/registry";
import { toConnectedAccount, loadSocialAccount, ensureFreshToken } from "@/lib/publishing/engine";
import { logAudit } from "@/lib/audit";
import { redactSensitive } from "@/lib/crypto";
import { rateLimit, tooManyRequests } from "@/lib/rate-limit";

/** Re-validate a stored connection against the live platform API. */
export const POST = route(async (_req: NextRequest, ctx) => {
  const auth = await requireApiAuth();
  const { id } = await ctx.params;
  const limit = rateLimit(`validate:${auth.user.id}`, 20, 10 * 60 * 1000);
  if (!limit.ok) return tooManyRequests(limit.retryAfterSeconds);
  const row = await loadSocialAccount(id);
  if (!row || row.workspace_id !== auth.workspace.id) throw new HttpError("Account not found.", 404, "not_found");
  if (row.status === "disconnected") throw new HttpError("This account is disconnected. Reconnect it first.", 409, "disconnected");
  const adapter = getAdapter(row.platform as any);
  let account = toConnectedAccount(row);
  try {
    account = await ensureFreshToken(adapter, account);
    const result = await adapter.validateConnection(account);
    const now = nowIso();
    if (result.ok) {
      await run(`UPDATE social_accounts SET status = 'connected', status_error = NULL, last_validated_at = ?, updated_at = ?, account_name = ?, account_handle = ? WHERE id = ?`, [
        now,
        now,
        result.profile?.name ?? row.account_name,
        result.profile?.handle ?? row.account_handle,
        id,
      ]);
      await logAudit({ workspaceId: auth.workspace.id, userId: auth.user.id, action: "social.validated", entityType: "social_account", entityId: id, metadata: { ok: true } });
      return ok({ ok: true, status: "connected", message: "Connection is valid." });
    }
    const resultError = redactSensitive(result.error ?? "Validation failed.");
    await run(`UPDATE social_accounts SET status = 'needs_reauth', status_error = ?, last_validated_at = ?, updated_at = ? WHERE id = ?`, [
      resultError.slice(0, 500),
      now,
      now,
      id,
    ]);
    return ok({ ok: false, status: "needs_reauth", message: resultError }, 200);
  } catch (e: any) {
    const message = redactSensitive(String(e?.message ?? "Validation failed.")).slice(0, 500);
    await run(`UPDATE social_accounts SET status = 'error', status_error = ?, last_validated_at = ?, updated_at = ? WHERE id = ?`, [message, nowIso(), nowIso(), id]);
    return ok({ ok: false, status: "error", message }, 200);
  }
});
