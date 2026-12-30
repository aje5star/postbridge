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
import { signedMediaUrl } from "../media";

const PINTEREST_BASE = "https://api.pinterest.com/v5";

/** Pinterest adapter: publishes image Pins to the first board on the account. */
export class PinterestAdapter extends BaseOAuthAdapter {
  platform: PlatformId = "pinterest";
  displayName = "Pinterest";
  protected config = {
    platform: "pinterest" as PlatformId,
    authUrl: "https://www.pinterest.com/oauth/",
    tokenUrl: `${PINTEREST_BASE}/oauth/token`,
    scopes: ["boards:read", "pins:read", "pins:write", "user_accounts:read"],
    basicAuthToken: true,
  };

  private basic(): string {
    return `Basic ${Buffer.from(`${this.clientId}:${this.clientSecret}`).toString("base64")}`;
  }

  async exchangeCode(params: { code: string; redirectUri: string }): Promise<AccountTokens> {
    const data = await httpJson<any>(this.config.tokenUrl, {
      method: "POST",
      headers: { Authorization: this.basic(), "Content-Type": "application/x-www-form-urlencoded", "User-Agent": USER_AGENT },
      body: formBody({ grant_type: "authorization_code", code: params.code, redirect_uri: params.redirectUri }),
    });
    if (!data?.access_token) throw new PlatformError("Pinterest did not return an access token.", { code: "token_exchange_failed" });
    return {
      accessToken: data.access_token,
      refreshToken: data.refresh_token ?? null,
      expiresAt: data.expires_in ? new Date(Date.now() + Number(data.expires_in) * 1000).toISOString() : null,
      scopes: typeof data.scope === "string" ? data.scope.split(/[ ,]+/) : this.config.scopes,
    };
  }

  async refreshToken(account: ConnectedAccount): Promise<AccountTokens | null> {
    if (!account.refreshToken) return null;
    const data = await httpJson<any>(this.config.tokenUrl, {
      method: "POST",
      headers: { Authorization: this.basic(), "Content-Type": "application/x-www-form-urlencoded", "User-Agent": USER_AGENT },
      body: formBody({ grant_type: "refresh_token", refresh_token: account.refreshToken }),
    });
    if (!data?.access_token) throw new PlatformError("Pinterest did not return a refreshed token.", { code: "refresh_failed" });
    return {
      accessToken: data.access_token,
      refreshToken: data.refresh_token ?? account.refreshToken,
      expiresAt: data.expires_in ? new Date(Date.now() + Number(data.expires_in) * 1000).toISOString() : null,
    };
  }

  async fetchAccount(account: ConnectedAccount): Promise<AccountProfile> {
    const user = await httpJson<any>(`${PINTEREST_BASE}/user_account`, { headers: this.bearer(account) });
    const boards = await httpJson<{ items?: { id: string; name: string }[] }>(`${PINTEREST_BASE}/boards?page_size=25`, {
      headers: this.bearer(account),
    });
    const board = boards.items?.[0];
    if (!board) throw new PlatformError("No Pinterest board was found. Create a board first, then connect again.", { code: "no_board" });
    return {
      externalId: String(user.username ?? user.id ?? account.externalId ?? ""),
      name: user.username ? `@${user.username}` : "Pinterest account",
      handle: user.username ? `@${user.username}` : null,
      avatarUrl: user.profile_image ?? null,
      metadata: { boardId: board.id, boardName: board.name, username: user.username },
    };
  }

  async uploadMedia(_account: ConnectedAccount, media: MediaInput[]): Promise<UploadedMedia[]> {
    return media.map((m, i) => ({ providerId: `url-${i}`, kind: m.kind }));
  }

  async publishPost(account: ConnectedAccount, content: PostContent): Promise<PublishResult> {
    const image = content.media.find((m) => m.kind === "image") as (MediaInput & { mediaId?: string }) | undefined;
    if (!image?.mediaId) throw new PlatformError("Pinterest requires one image to create a Pin.", { code: "media_required" });
    const boardId = account.metadata.boardId;
    if (!boardId) throw new PlatformError("Pinterest board is missing. Reconnect the account.", { code: "no_board" });
    const body: Record<string, unknown> = {
      board_id: boardId,
      title: (content.title || content.caption || "Pin").slice(0, 100),
      description: content.caption ?? "",
      media_source: { source_type: "image_url", url: signedMediaUrl(image.mediaId, 3600) },
    };
    if (content.linkUrl) body.link = content.linkUrl;
    const res = await httpJson<any>(`${PINTEREST_BASE}/pins`, {
      method: "POST",
      headers: { ...this.bearer(account), "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!res?.id) throw new PlatformError("Pinterest did not confirm the Pin.", { code: "not_confirmed" });
    return { externalPostId: String(res.id), externalUrl: `https://www.pinterest.com/pin/${res.id}/`, providerResponse: { id: res.id } };
  }

  async checkPublishingStatus(account: ConnectedAccount, externalPostId: string) {
    try {
      const res = await httpJson<any>(`${PINTEREST_BASE}/pins/${encodeURIComponent(externalPostId)}`, { headers: this.bearer(account) });
      return res?.id ? { status: "published" as const } : { status: "failed" as const, error: "Pin not found." };
    } catch (e: any) {
      return { status: "failed" as const, error: e?.message ?? "Pinterest status check failed." };
    }
  }
}
