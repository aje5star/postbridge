import { BaseOAuthAdapter, formBody, httpJson, USER_AGENT } from "./base";
import {
  PlatformError,
  type AccountProfile,
  type AccountTokens,
  type ConnectedAccount,
  type MediaInput,
  type PostContent,
  type PublishResult,
  type UploadedMedia,
} from "./types";
import type { PlatformId } from "../platforms";

const X_API = "https://api.x.com/2";

/**
 * X (Twitter) adapter using OAuth 2.0 Authorization Code + PKCE.
 * Set X_CLIENT_ID (and X_CLIENT_SECRET for confidential clients).
 */
export class XAdapter extends BaseOAuthAdapter {
  platform: PlatformId = "x";
  displayName = "X";
  protected config = {
    platform: "x" as PlatformId,
    authUrl: "https://x.com/i/oauth2/authorize",
    tokenUrl: `${X_API}/oauth2/token`,
    scopes: ["tweet.read", "tweet.write", "users.read", "offline.access", "media.write"],
    pkce: true,
  };

  private tokenHeaders(): Record<string, string> {
    const headers: Record<string, string> = {
      Accept: "application/json",
      "Content-Type": "application/x-www-form-urlencoded",
      "User-Agent": USER_AGENT,
    };
    if (this.clientSecret) {
      headers.Authorization = `Basic ${Buffer.from(`${this.clientId}:${this.clientSecret}`).toString("base64")}`;
    }
    return headers;
  }

  async exchangeCode(params: { code: string; redirectUri: string; codeVerifier?: string }): Promise<AccountTokens> {
    const body: Record<string, string> = {
      grant_type: "authorization_code",
      code: params.code,
      redirect_uri: params.redirectUri,
      code_verifier: params.codeVerifier ?? "",
    };
    if (!this.clientSecret) body.client_id = this.clientId;
    const data = await httpJson<any>(this.config.tokenUrl, { method: "POST", headers: this.tokenHeaders(), body: formBody(body) });
    if (!data?.access_token) throw new PlatformError("X did not return an access token.", { code: "token_exchange_failed" });
    return {
      accessToken: data.access_token,
      refreshToken: data.refresh_token ?? null,
      expiresAt: data.expires_in ? new Date(Date.now() + Number(data.expires_in) * 1000).toISOString() : null,
      scopes: typeof data.scope === "string" ? data.scope.split(" ") : this.config.scopes,
    };
  }

  async refreshToken(account: ConnectedAccount): Promise<AccountTokens | null> {
    if (!account.refreshToken) return null;
    const body: Record<string, string> = { grant_type: "refresh_token", refresh_token: account.refreshToken };
    if (!this.clientSecret) body.client_id = this.clientId;
    const data = await httpJson<any>(this.config.tokenUrl, { method: "POST", headers: this.tokenHeaders(), body: formBody(body) });
    if (!data?.access_token) throw new PlatformError("X did not return a refreshed token.", { code: "refresh_failed" });
    return {
      accessToken: data.access_token,
      refreshToken: data.refresh_token ?? account.refreshToken,
      expiresAt: data.expires_in ? new Date(Date.now() + Number(data.expires_in) * 1000).toISOString() : null,
    };
  }

  async fetchAccount(account: ConnectedAccount): Promise<AccountProfile> {
    const res = await httpJson<any>(`${X_API}/users/me?user.fields=profile_image_url,username,name`, {
      headers: this.bearer(account),
    });
    const d = res?.data;
    if (!d?.id) throw new PlatformError("X did not return a user profile.", { code: "no_profile" });
    return {
      externalId: d.id,
      name: d.name || d.username,
      handle: d.username ? `@${d.username}` : null,
      avatarUrl: d.profile_image_url ?? null,
      metadata: { username: d.username },
    };
  }

  async uploadMedia(account: ConnectedAccount, media: MediaInput[]): Promise<UploadedMedia[]> {
    const uploaded: UploadedMedia[] = [];
    for (const m of media) {
      const body: Record<string, string> = {
        media: m.buffer.toString("base64"),
        media_category: m.kind === "video" ? "tweet_video" : "tweet_image",
      };
      const res = await httpJson<any>(`${X_API}/media/upload`, {
        method: "POST",
        headers: { ...this.bearer(account), "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const id = res?.data?.id ?? res?.media_id_string ?? res?.data?.media_key;
      if (!id) throw new PlatformError("X did not return a media ID.", { code: "media_upload_failed" });
      if (m.kind === "video") await this.waitForMedia(account, String(id));
      uploaded.push({ providerId: String(id), kind: m.kind });
    }
    return uploaded;
  }

  private async waitForMedia(account: ConnectedAccount, mediaId: string) {
    for (let i = 0; i < 20; i++) {
      const res = await httpJson<any>(`${X_API}/media/upload?command=STATUS&media_id=${encodeURIComponent(mediaId)}`, { headers: this.bearer(account) }).catch(() => null);
      const state = res?.data?.processing_info?.state ?? res?.processing_info?.state;
      if (!state || state === "succeeded") return;
      if (state === "failed") throw new PlatformError("X could not process the video.", { code: "media_processing_failed" });
      await new Promise((r) => setTimeout(r, 3000));
    }
    throw new PlatformError("X video processing timed out.", { code: "timeout", retryable: true });
  }

  async publishPost(account: ConnectedAccount, content: PostContent): Promise<PublishResult> {
    const uploaded = content.media.length ? await this.uploadMedia(account, content.media) : [];
    const text = content.linkUrl && !content.caption.includes(content.linkUrl) ? `${content.caption} ${content.linkUrl}`.trim() : content.caption;
    const payload: Record<string, unknown> = { text };
    if (uploaded.length) payload.media = { media_ids: uploaded.map((u) => u.providerId) };
    const res = await httpJson<any>(`${X_API}/tweets`, {
      method: "POST",
      headers: { ...this.bearer(account), "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const id = res?.data?.id;
    if (!id) throw new PlatformError("X did not confirm the post.", { code: "not_confirmed" });
    const username = account.metadata.username;
    return {
      externalPostId: String(id),
      externalUrl: username ? `https://x.com/${username}/status/${id}` : `https://x.com/i/web/status/${id}`,
      providerResponse: { id, media_ids: uploaded.map((u) => u.providerId) },
    };
  }

  async checkPublishingStatus(account: ConnectedAccount, externalPostId: string) {
    try {
      const res = await httpJson<any>(`${X_API}/tweets/${encodeURIComponent(externalPostId)}?tweet.fields=id`, { headers: this.bearer(account) });
      return res?.data?.id ? { status: "published" as const } : { status: "failed" as const, error: "Post not found on X." };
    } catch (e: any) {
      return { status: "failed" as const, error: e?.message ?? "X status check failed." };
    }
  }
}
