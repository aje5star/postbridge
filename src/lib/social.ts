import { all, get, run, nowIso, parseJson } from "./db";
import { encryptToken, newId, randomToken, sha256, decryptToken, redactSensitive } from "./crypto";
import { HttpError } from "./http";
import { getAdapter } from "./publishers/registry";
import type { AccountProfile, AccountTokens } from "./publishers/types";
import { isPlatformId, PLATFORMS, type PlatformId } from "./platforms";
import { getWorkspaceUsage } from "./entitlements";
import { logAudit } from "./audit";

export type SocialAccountPublic = {
  id: string;
  workspace_id: string;
  platform: PlatformId;
  account_name: string;
  account_handle: string | null;
  account_avatar_url: string | null;
  external_id: string;
  status: "connected" | "needs_reauth" | "error" | "disconnected";
  status_error: string | null;
  connected_at: string | null;
  last_validated_at: string | null;
  last_refreshed_at: string | null;
  token_expires_at: string | null;
  scopes: string[];
  metadata: Record<string, any>;
  created_at: string;
};

type SocialAccountDbRow = Omit<SocialAccountPublic, "scopes" | "metadata"> & {
  scopes: string;
  metadata: string;
  access_token_enc: string | null;
  refresh_token_enc: string | null;
  connected_by: string | null;
};

const PUBLIC_COLUMNS = `id, workspace_id, platform, account_name, account_handle, account_avatar_url, external_id, status, status_error,
  connected_at, last_validated_at, last_refreshed_at, token_expires_at, scopes, metadata, created_at`;

export async function listSocialAccounts(workspaceId: string, includeDisconnected = false): Promise<SocialAccountPublic[]> {
  const rows = await all<SocialAccountDbRow>(
    `SELECT ${PUBLIC_COLUMNS} FROM social_accounts WHERE workspace_id = ? ${includeDisconnected ? "" : "AND status <> 'disconnected'"} ORDER BY created_at ASC`,
    [workspaceId]
  );
  return rows.map(toPublic);
}

export async function getSocialAccountPublic(workspaceId: string, id: string): Promise<SocialAccountPublic | null> {
  const row = await get<SocialAccountDbRow>(`SELECT ${PUBLIC_COLUMNS} FROM social_accounts WHERE id = ? AND workspace_id = ?`, [id, workspaceId]);
  return row ? toPublic(row) : null;
}

function toPublic(row: SocialAccountDbRow): SocialAccountPublic {
  return {
    ...row,
    platform: row.platform as PlatformId,
    scopes: parseJson<string[]>(row.scopes, []),
    metadata: parseJson<Record<string, any>>(row.metadata, {}),
  };
}

export function tokenState(account: { token_expires_at: string | null; status: string }): "valid" | "expiring" | "expired" | "unknown" {
  if (account.status !== "connected") return "unknown";
  if (!account.token_expires_at) return "unknown";
  const ms = new Date(account.token_expires_at).getTime() - Date.now();
  if (ms <= 0) return "expired";
  if (ms < 24 * 3600 * 1000) return "expiring";
  return "valid";
}

/** Store a freshly authorized account. Reconnecting an existing account updates it in place. */
export async function saveConnectedAccount(params: {
  workspaceId: string;
  userId: string;
  platform: PlatformId;
  tokens: AccountTokens;
  profile: AccountProfile;
  scopesOverride?: string[];
}): Promise<string> {
  const { workspaceId, userId, platform, profile } = params;
  const tokens = profile.tokens ?? params.tokens;
  const existing = await get<{ id: string; status: string }>(
    `SELECT id, status FROM social_accounts WHERE workspace_id = ? AND platform = ? AND external_id = ?`,
    [workspaceId, platform, profile.externalId]
  );

  if (!existing) {
    const usage = await getWorkspaceUsage(workspaceId);
    const active = Number(
      (await get<{ c: number }>(`SELECT COUNT(*) AS c FROM social_accounts WHERE workspace_id = ? AND status <> 'disconnected'`, [workspaceId]))?.c ?? 0
    );
    if (active >= usage.plan.maxSocialAccounts) {
      throw new HttpError(
        `Your ${usage.plan.name} plan allows ${usage.plan.maxSocialAccounts} connected social profiles. Disconnect one or upgrade to Pro.`,
        402,
        "plan_limit"
      );
    }
  }

  const scopes = JSON.stringify(tokens.scopes ?? params.scopesOverride ?? []);
  const metadata = JSON.stringify(profile.metadata ?? {});
  const now = nowIso();
  if (existing) {
    await run(
      `UPDATE social_accounts SET platform = ?, account_name = ?, account_handle = ?, account_avatar_url = ?, access_token_enc = ?, refresh_token_enc = ?,
        token_expires_at = ?, scopes = ?, status = 'connected', status_error = NULL, connected_by = ?, connected_at = ?, last_validated_at = ?,
        metadata = ?, updated_at = ? WHERE id = ? AND workspace_id = ?`,
      [
        platform,
        profile.name,
        profile.handle ?? null,
        profile.avatarUrl ?? null,
        encryptToken(tokens.accessToken),
        tokens.refreshToken ? encryptToken(tokens.refreshToken) : null,
        tokens.expiresAt ?? null,
        scopes,
        userId,
        now,
        now,
        metadata,
        now,
        existing.id,
        workspaceId,
      ]
    );
    await logAudit({ workspaceId, userId, action: "social.reconnected", entityType: "social_account", entityId: existing.id, metadata: { platform } });
    return existing.id;
  }

  const id = newId("soc");
  await run(
    `INSERT INTO social_accounts (id, workspace_id, platform, account_name, account_handle, account_avatar_url, external_id, access_token_enc, refresh_token_enc,
       token_expires_at, scopes, status, connected_by, connected_at, last_validated_at, metadata)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'connected', ?, ?, ?, ?)`,
    [
      id,
      workspaceId,
      platform,
      profile.name,
      profile.handle ?? null,
      profile.avatarUrl ?? null,
      profile.externalId,
      encryptToken(tokens.accessToken),
      tokens.refreshToken ? encryptToken(tokens.refreshToken) : null,
      tokens.expiresAt ?? null,
      scopes,
      userId,
      now,
      now,
      metadata,
    ]
  );
  await logAudit({ workspaceId, userId, action: "social.connected", entityType: "social_account", entityId: id, metadata: { platform, account: profile.name } });
  return id;
}

/** Disconnect: revoke where possible, wipe stored tokens, keep the record for publishing history. */
export async function disconnectSocialAccount(params: { workspaceId: string; userId: string; accountId: string; ip?: string }) {
  const row = await get<SocialAccountDbRow>(`SELECT * FROM social_accounts WHERE id = ? AND workspace_id = ?`, [params.accountId, params.workspaceId]);
  if (!row) throw new HttpError("Social account not found.", 404, "not_found");
  if (!isPlatformId(row.platform)) throw new HttpError("Unsupported platform.", 400, "unsupported_platform");
  const adapter = getAdapter(row.platform);
  const connected = {
    id: row.id,
    workspaceId: row.workspace_id,
    platform: row.platform,
    accountName: row.account_name,
    accountHandle: row.account_handle,
    externalId: row.external_id,
    accessToken: row.access_token_enc ? decryptToken(row.access_token_enc) : null,
    refreshToken: row.refresh_token_enc ? decryptToken(row.refresh_token_enc) : null,
    tokenExpiresAt: row.token_expires_at,
    metadata: parseJson<Record<string, any>>(row.metadata, {}),
  };
  try {
    await adapter.disconnectAccount(connected);
  } catch (e) {
    console.warn("[social] provider revoke failed (continuing with local disconnect)", redactSensitive(String((e as any)?.message ?? e)).slice(0, 300));
  }
  const now = nowIso();
  await run(
    `UPDATE social_accounts SET status = 'disconnected', status_error = NULL, access_token_enc = NULL, refresh_token_enc = NULL, token_expires_at = NULL, updated_at = ?
      WHERE id = ? AND workspace_id = ?`,
    [now, row.id, params.workspaceId]
  );
  // Cancel queued jobs that target this account.
  await run(
    `UPDATE publishing_jobs SET status = 'cancelled', updated_at = ? WHERE destination_id IN
       (SELECT id FROM post_destinations WHERE social_account_id = ? AND status IN ('scheduled','pending'))`,
    [now, row.id]
  );
  await logAudit({ workspaceId: params.workspaceId, userId: params.userId, action: "social.disconnected", entityType: "social_account", entityId: row.id, ip: params.ip });
}

/** Create a single-use OAuth state row bound to the user, workspace and platform. */
export async function createOAuthState(params: {
  userId: string;
  workspaceId: string;
  platform: PlatformId;
  redirectUri: string;
  codeVerifier?: string;
  options?: Record<string, string>;
}): Promise<string> {
  const state = randomToken(24);
  await run(
    `INSERT INTO oauth_states (id, state, user_id, workspace_id, platform, code_verifier, redirect_to, expires_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      newId("oas"),
      state,
      params.userId,
      params.workspaceId,
      params.platform,
      params.codeVerifier ?? null,
      JSON.stringify({ redirectUri: params.redirectUri, options: params.options ?? {} }),
      new Date(Date.now() + 10 * 60 * 1000).toISOString(),
    ]
  );
  return state;
}

export async function consumeOAuthState(state: string, userId: string, platform: string) {
  const row = await get<{
    id: string;
    state: string;
    user_id: string;
    workspace_id: string;
    platform: string;
    code_verifier: string | null;
    redirect_to: string | null;
    expires_at: string;
    used_at: string | null;
  }>(`SELECT * FROM oauth_states WHERE state = ?`, [state]);
  if (!row) return null;
  if (row.used_at) return null;
  if (row.user_id !== userId || row.platform !== platform) return null;
  if (new Date(row.expires_at).getTime() < Date.now()) return null;
  const used = await run(`UPDATE oauth_states SET used_at = ? WHERE id = ? AND used_at IS NULL`, [nowIso(), row.id]);
  if (used.changes !== 1) return null;
  return {
    workspaceId: row.workspace_id,
    codeVerifier: row.code_verifier ?? undefined,
    redirectUri: parseJson<{ redirectUri?: string }>(row.redirect_to, {}).redirectUri ?? "",
    options: parseJson<{ options?: Record<string, string> }>(row.redirect_to, {}).options ?? {},
  };
}

export function publicProviderInfo() {
  return Object.values(PLATFORMS).map((p) => {
    const adapter = getAdapter(p.id);
    return {
      platform: p.id,
      name: p.name,
      configured: adapter.isConfigured(),
      missing: adapter.missingConfig(),
      connectionMethod: p.connectionMethod,
    };
  });
}
