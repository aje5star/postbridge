import { BaseOAuthAdapter, httpJson, formBody, USER_AGENT } from "./base";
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

const TIKTOK_API = "https://open.tiktokapis.com/v2";

/** TikTok adapter: Content Posting API (direct post, single-chunk upload). */
export class TikTokAdapter extends BaseOAuthAdapter {
  platform: PlatformId = "tiktok";
  displayName = "TikTok";
  protected config = {
    platform: "tiktok" as PlatformId,
    authUrl: "https://www.tiktok.com/v2/auth/authorize/",
    tokenUrl: `${TIKTOK_API}/oauth/token/`,
    scopes: ["user.info.basic", "video.publish"],
    scopeSeparator: ",",
  };

  async exchangeCode(params: { code: string; redirectUri: string }): Promise<AccountTokens> {
    const data = await httpJson<any>(this.config.tokenUrl, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", "User-Agent": USER_AGENT },
      body: formBody({
        client_key: this.clientId,
        client_secret: this.clientSecret,
        code: params.code,
        grant_type: "authorization_code",
        redirect_uri: params.redirectUri,
      }),
    });
    if (!data?.access_token) throw new PlatformError(`TikTok did not return an access token. ${data?.error_description ?? ""}`.trim(), { code: "token_exchange_failed" });
    return {
      accessToken: data.access_token,
      refreshToken: data.refresh_token ?? null,
      expiresAt: data.expires_in ? new Date(Date.now() + Number(data.expires_in) * 1000).toISOString() : null,
      scopes: typeof data.scope === "string" ? data.scope.split(",") : this.config.scopes,
    };
  }

  async refreshToken(account: ConnectedAccount): Promise<AccountTokens | null> {
    if (!account.refreshToken) return null;
    const data = await httpJson<any>(this.config.tokenUrl, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", "User-Agent": USER_AGENT },
      body: formBody({
        client_key: this.clientId,
        client_secret: this.clientSecret,
        grant_type: "refresh_token",
        refresh_token: account.refreshToken,
      }),
    });
    if (!data?.access_token) throw new PlatformError("TikTok did not return a refreshed token.", { code: "refresh_failed" });
    return {
      accessToken: data.access_token,
      refreshToken: data.refresh_token ?? account.refreshToken,
      expiresAt: data.expires_in ? new Date(Date.now() + Number(data.expires_in) * 1000).toISOString() : null,
    };
  }

  async fetchAccount(account: ConnectedAccount): Promise<AccountProfile> {
    const res = await httpJson<any>(`${TIKTOK_API}/user/info/?fields=open_id,display_name,username,avatar_url`, {
      headers: this.bearer(account),
    });
    const u = res?.data?.user;
    if (!u?.open_id) throw new PlatformError("TikTok did not return a user profile.", { code: "no_profile" });
    return {
      externalId: String(u.open_id),
      name: u.display_name || u.username || "TikTok account",
      handle: u.username ? `@${u.username}` : null,
      avatarUrl: u.avatar_url ?? null,
      metadata: { username: u.username },
    };
  }

  async uploadMedia(_account: ConnectedAccount, media: MediaInput[]): Promise<UploadedMedia[]> {
    return media.map((m, i) => ({ providerId: `inline-${i}`, kind: m.kind }));
  }

  async publishPost(account: ConnectedAccount, content: PostContent): Promise<PublishResult> {
    const video = content.media.find((m) => m.kind === "video");
    if (!video) throw new PlatformError("TikTok requires a video file.", { code: "media_required" });
    const size = video.buffer.length;
    const init = await httpJson<any>(`${TIKTOK_API}/post/publish/video/init/`, {
      method: "POST",
      headers: { ...this.bearer(account), "Content-Type": "application/json; charset=UTF-8" },
      body: JSON.stringify({
        post_info: {
          title: (content.caption ?? "").slice(0, 2200),
          privacy_level: "SELF_ONLY",
          disable_duet: false,
          disable_comment: false,
          disable_stitch: false,
        },
        source_info: { source: "FILE_UPLOAD", video_size: size, chunk_size: size, total_chunk_count: 1 },
      }),
    });
    if (init?.error?.code && init.error.code !== "ok") {
      throw new PlatformError(`TikTok rejected the publish request: ${init.error.message ?? init.error.code}`, { code: "provider_error" });
    }
    const publishId = init?.data?.publish_id;
    const uploadUrl = init?.data?.upload_url;
    if (!publishId || !uploadUrl) throw new PlatformError("TikTok did not return an upload URL.", { code: "provider_error" });
    const put = await fetch(uploadUrl, {
      method: "PUT",
      headers: {
        "Content-Type": video.mimeType,
        "Content-Range": `bytes 0-${size - 1}/${size}`,
        "Content-Length": String(size),
      },
      body: new Uint8Array(video.buffer),
    });
    if (!put.ok) throw new PlatformError(`TikTok upload failed (${put.status}).`, { code: "media_upload_failed", retryable: put.status >= 500 });

    // Poll briefly: TikTok processes asynchronously. If it is still processing we report the publish id and
    // let checkPublishingStatus follow up rather than claiming success early.
    for (let i = 0; i < 6; i++) {
      await new Promise((r) => setTimeout(r, 3000));
      const status = await this.fetchStatus(account, publishId);
      if (status.status === "published") {
        return { externalPostId: publishId, externalUrl: null, providerResponse: { publish_id: publishId, status: "PUBLISH_COMPLETE" } };
      }
      if (status.status === "failed") throw new PlatformError(status.error ?? "TikTok reported the publish failed.", { code: "publish_failed" });
    }
    return { externalPostId: publishId, externalUrl: null, providerResponse: { publish_id: publishId, status: "PROCESSING" } };
  }

  private async fetchStatus(account: ConnectedAccount, publishId: string): Promise<{ status: "published" | "pending" | "failed"; error?: string }> {
    try {
      const res = await httpJson<any>(`${TIKTOK_API}/post/publish/status/fetch/`, {
        method: "POST",
        headers: { ...this.bearer(account), "Content-Type": "application/json; charset=UTF-8" },
        body: JSON.stringify({ publish_id: publishId }),
      });
      const st = res?.data?.status;
      if (st === "PUBLISH_COMPLETE") return { status: "published" };
      if (st === "FAILED" || st === "PUBLISH_FAILED") return { status: "failed", error: res?.data?.fail_reason ?? "TikTok publish failed." };
      return { status: "pending" };
    } catch (e: any) {
      return { status: "pending", error: e?.message };
    }
  }

  async checkPublishingStatus(account: ConnectedAccount, externalPostId: string) {
    return this.fetchStatus(account, externalPostId);
  }
}
