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

/** Reddit adapter: text or link posts to the subreddit chosen at connect time. */
export class RedditAdapter extends BaseOAuthAdapter {
  platform: PlatformId = "reddit";
  displayName = "Reddit";
  protected config = {
    platform: "reddit" as PlatformId,
    authUrl: "https://www.reddit.com/api/v1/authorize",
    tokenUrl: "https://www.reddit.com/api/v1/access_token",
    scopes: ["identity", "submit", "read"],
    basicAuthToken: true,
    extraAuthParams: { duration: "permanent" },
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
    if (!data?.access_token) throw new PlatformError("Reddit did not return an access token.", { code: "token_exchange_failed" });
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
    if (!data?.access_token) throw new PlatformError("Reddit did not return a refreshed token.", { code: "refresh_failed" });
    return { accessToken: data.access_token, refreshToken: data.refresh_token ?? account.refreshToken, expiresAt: null };
  }

  async fetchAccount(account: ConnectedAccount): Promise<AccountProfile> {
    const me = await httpJson<any>("https://oauth.reddit.com/api/v1/me", {
      headers: { ...this.bearer(account), "User-Agent": USER_AGENT },
    });
    if (!me?.name) throw new PlatformError("Reddit did not return a profile.", { code: "no_profile" });
    const subreddit = String(account.metadata.subreddit ?? "").replace(/^\/?r\//i, "").trim();
    if (subreddit) {
      await httpJson<any>(`https://oauth.reddit.com/r/${encodeURIComponent(subreddit)}/about`, {
        headers: { ...this.bearer(account), "User-Agent": USER_AGENT },
      }).catch(() => {
        throw new PlatformError(`Subreddit r/${subreddit} was not found or is not accessible.`, { code: "no_subreddit" });
      });
    }
    return {
      externalId: String(me.id ?? me.name),
      name: `u/${me.name}`,
      handle: `r/${subreddit}`,
      avatarUrl: me.icon_img ? String(me.icon_img).split("?")[0] : null,
      metadata: { username: me.name, subreddit: subreddit || null },
    };
  }

  async uploadMedia(_account: ConnectedAccount, media: MediaInput[]): Promise<UploadedMedia[]> {
    return media.map((m, i) => ({ providerId: `inline-${i}`, kind: m.kind }));
  }

  async publishPost(account: ConnectedAccount, content: PostContent): Promise<PublishResult> {
    const subreddit = String(account.metadata.subreddit ?? "").replace(/^\/?r\//i, "").trim();
    if (!subreddit) throw new PlatformError("No subreddit is configured for this Reddit account. Reconnect and choose one.", { code: "no_subreddit" });
    const title = (content.title || content.caption.split("\n")[0] || "Post from PostBridge").slice(0, 300);
    const isLink = Boolean(content.linkUrl);
    const text = content.caption ?? "";
    const res = await httpJson<any>("https://oauth.reddit.com/api/submit", {
      method: "POST",
      headers: {
        ...this.bearer(account),
        "Content-Type": "application/x-www-form-urlencoded",
        "User-Agent": USER_AGENT,
      },
      body: formBody({
        sr: subreddit,
        title,
        kind: isLink ? "link" : "self",
        ...(isLink ? { url: content.linkUrl! } : { text }),
        api_type: "json",
        resubmit: "true",
      } as Record<string, string>),
    });
    const errors = res?.json?.errors;
    if (errors?.length) {
      throw new PlatformError(`Reddit rejected the post: ${errors.map((e: any[]) => e[1] ?? e[0]).join("; ")}`, { code: "provider_error" });
    }
    const data = res?.json?.data;
    if (!data?.id) throw new PlatformError("Reddit did not confirm the post.", { code: "not_confirmed" });
    return {
      externalPostId: String(data.id),
      externalUrl: data.url ? `https://www.reddit.com${data.url}` : `https://www.reddit.com/r/${subreddit}/comments/${data.id}`,
      providerResponse: { id: data.id, url: data.url },
    };
  }

  async checkPublishingStatus(account: ConnectedAccount, externalPostId: string) {
    try {
      const res = await httpJson<any>(`https://oauth.reddit.com/api/info?id=t3_${encodeURIComponent(externalPostId)}`, {
        headers: { ...this.bearer(account), "User-Agent": USER_AGENT },
      });
      const children = res?.data?.children ?? [];
      return children.length > 0 ? { status: "published" as const } : { status: "failed" as const, error: "Post not found on Reddit." };
    } catch (e: any) {
      return { status: "pending" as const, error: e?.message };
    }
  }
}
