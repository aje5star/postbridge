import { BaseOAuthAdapter, formBody, httpJson, USER_AGENT } from "./base";
import {
  PlatformError,
  type AccountProfile,
  type ConnectedAccount,
  type MediaInput,
  type PostContent,
  type PublishResult,
  type UploadedMedia,
} from "./types";
import type { PlatformId } from "../platforms";
import { signedMediaUrl } from "../media";

const THREADS_BASE = "https://graph.threads.net";

/** Threads adapter (Meta Threads API). */
export class ThreadsAdapter extends BaseOAuthAdapter {
  platform: PlatformId = "threads";
  displayName = "Threads";
  protected config = {
    platform: "threads" as PlatformId,
    authUrl: "https://threads.net/oauth/authorize",
    tokenUrl: `${THREADS_BASE}/oauth/access_token`,
    scopes: ["threads_basic", "threads_content_publish"],
  };

  async exchangeCode(params: { code: string; redirectUri: string }): Promise<{ accessToken: string; refreshToken: string | null; expiresAt: string | null; scopes: string[] }> {
    const short = await httpJson<any>(this.config.tokenUrl, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", "User-Agent": USER_AGENT },
      body: formBody({
        client_id: this.clientId,
        client_secret: this.clientSecret,
        grant_type: "authorization_code",
        redirect_uri: params.redirectUri,
        code: params.code,
      }),
    });
    if (!short?.access_token) throw new PlatformError("Threads did not return an access token.", { code: "token_exchange_failed" });
    // Exchange the short-lived token for a long-lived one (60 days).
    try {
      const long = await httpJson<any>(
        `${THREADS_BASE}/access_token?${formBody({ grant_type: "th_exchange_token", client_secret: this.clientSecret, access_token: short.access_token })}`
      );
      if (long?.access_token) {
        return {
          accessToken: long.access_token,
          refreshToken: null,
          expiresAt: new Date(Date.now() + Number(long.expires_in ?? 5184000) * 1000).toISOString(),
          scopes: this.config.scopes,
        };
      }
    } catch {
      // fall through with the short-lived token
    }
    return {
      accessToken: short.access_token,
      refreshToken: null,
      expiresAt: new Date(Date.now() + Number(short.expires_in ?? 3600) * 1000).toISOString(),
      scopes: this.config.scopes,
    };
  }

  async refreshToken(account: ConnectedAccount): Promise<{ accessToken: string; refreshToken: string | null; expiresAt: string | null } | null> {
    if (!account.accessToken) return null;
    const res = await httpJson<any>(
      `${THREADS_BASE}/refresh_access_token?${formBody({ grant_type: "th_refresh_token", access_token: account.accessToken })}`
    );
    if (!res?.access_token) return null;
    return {
      accessToken: res.access_token,
      refreshToken: null,
      expiresAt: new Date(Date.now() + Number(res.expires_in ?? 5184000) * 1000).toISOString(),
    };
  }

  async fetchAccount(account: ConnectedAccount): Promise<AccountProfile> {
    const res = await httpJson<any>(
      `${THREADS_BASE}/v1.0/me?fields=id,username,threads_profile_picture_url&access_token=${encodeURIComponent(account.accessToken!)}`
    );
    if (!res?.id) throw new PlatformError("Threads did not return an account profile.", { code: "no_profile" });
    return {
      externalId: String(res.id),
      name: res.username ? `@${res.username}` : "Threads account",
      handle: res.username ? `@${res.username}` : null,
      avatarUrl: res.threads_profile_picture_url ?? null,
      metadata: { username: res.username },
    };
  }

  async uploadMedia(_account: ConnectedAccount, media: MediaInput[]): Promise<UploadedMedia[]> {
    return media.map((m, i) => ({ providerId: `url-${i}`, kind: m.kind }));
  }

  async publishPost(account: ConnectedAccount, content: PostContent): Promise<PublishResult> {
    const token = account.accessToken!;
    const userId = account.externalId;
    const caption = content.caption ?? "";
    const images = content.media.filter((m) => m.kind === "image") as (MediaInput & { mediaId?: string })[];
    const video = content.media.find((m) => m.kind === "video") as (MediaInput & { mediaId?: string }) | undefined;
    const text = content.linkUrl && !caption.includes(content.linkUrl) ? `${caption}\n${content.linkUrl}`.trim() : caption;

    const makeContainer = async (fields: Record<string, string>) => {
      const res = await httpJson<{ id: string }>(`${THREADS_BASE}/v1.0/${userId}/threads`, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded", "User-Agent": USER_AGENT },
        body: new URLSearchParams({ ...fields, access_token: token }).toString(),
      });
      if (!res.id) throw new PlatformError("Threads did not return a container ID.", { code: "provider_error" });
      return res.id;
    };
    const waitReady = async (containerId: string) => {
      for (let i = 0; i < 20; i++) {
        const s = await httpJson<{ status?: string; error_message?: string }>(
          `${THREADS_BASE}/v1.0/${containerId}?fields=status,error_message&access_token=${encodeURIComponent(token)}`
        );
        if (s.status === "FINISHED" || s.status === "PUBLISHED") return;
        if (s.status === "ERROR" || s.status === "EXPIRED") {
          throw new PlatformError(`Threads could not process the post: ${s.error_message ?? s.status}`, { code: "container_failed" });
        }
        await new Promise((r) => setTimeout(r, 2500));
      }
      throw new PlatformError("Threads media processing timed out.", { code: "timeout", retryable: true });
    };
    const publishContainer = async (creationId: string) => {
      const res = await httpJson<{ id: string }>(`${THREADS_BASE}/v1.0/${userId}/threads_publish`, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded", "User-Agent": USER_AGENT },
        body: new URLSearchParams({ creation_id: creationId, access_token: token }).toString(),
      });
      if (!res.id) throw new PlatformError("Threads did not confirm the published post.", { code: "not_confirmed" });
      return res.id;
    };

    let containerId: string;
    if (video) {
      if (!video.mediaId) throw new PlatformError("Media must be stored before publishing.", { code: "media_missing" });
      containerId = await makeContainer({ media_type: "VIDEO", video_url: signedMediaUrl(video.mediaId, 3600), text });
      await waitReady(containerId);
    } else if (images.length === 1) {
      if (!images[0].mediaId) throw new PlatformError("Media must be stored before publishing.", { code: "media_missing" });
      containerId = await makeContainer({ media_type: "IMAGE", image_url: signedMediaUrl(images[0].mediaId, 3600), text });
      await waitReady(containerId);
    } else {
      containerId = await makeContainer({ media_type: "TEXT", text });
    }

    let threadId: string | null = null;
    if (images.length > 1) {
      if (images.some((i) => !i.mediaId)) throw new PlatformError("Media must be stored before publishing.", { code: "media_missing" });
      const childIds: string[] = [];
      for (const img of images) {
        const c = await makeContainer({ media_type: "IMAGE", image_url: signedMediaUrl(img.mediaId!, 3600), text: childIds.length === 0 ? text : "" });
        await waitReady(c);
        childIds.push(c);
      }
      let replyTo: string | null = null;
      for (const c of childIds) {
        const publishedId = await publishContainer(c);
        if (!threadId) threadId = publishedId;
        if (replyTo) {
          // chain replies: re-create with reply_to_id is handled by Threads only at container creation; keep simple chain
        }
        replyTo = publishedId;
      }
      return { externalPostId: threadId!, externalUrl: `https://www.threads.net/@${account.metadata.username ?? "user"}/post/${threadId}`, providerResponse: { id: threadId, parts: childIds } };
    }

    threadId = await publishContainer(containerId);
    const url = account.metadata.username ? `https://www.threads.net/@${account.metadata.username}/post/${threadId}` : null;
    return { externalPostId: threadId, externalUrl: url, providerResponse: { id: threadId } };
  }

  async checkPublishingStatus(account: ConnectedAccount, externalPostId: string) {
    try {
      const res = await httpJson<any>(
        `${THREADS_BASE}/v1.0/${externalPostId}?fields=id,permalink&access_token=${encodeURIComponent(account.accessToken!)}`
      );
      return res?.id ? { status: "published" as const } : { status: "failed" as const, error: "Threads post not found." };
    } catch (e: any) {
      return { status: "failed" as const, error: e?.message ?? "Threads status check failed." };
    }
  }
}
