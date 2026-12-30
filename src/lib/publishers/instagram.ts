import { BaseOAuthAdapter, httpJson, USER_AGENT } from "./base";
import { GRAPH_BASE as GRAPH, GRAPH_VERSION } from "./facebook";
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

type IgAccount = { id: string; username?: string; name?: string; profile_picture_url?: string };

/**
 * Instagram professional-account adapter (Instagram API with Facebook Login).
 * Media is published from short-lived signed URLs because Instagram fetches
 * images/videos from a public URL.
 */
export class InstagramAdapter extends BaseOAuthAdapter {
  platform: PlatformId = "instagram";
  displayName = "Instagram";
  protected supportsRefresh = false;
  protected config = {
    platform: "instagram" as PlatformId,
    authUrl: `https://www.facebook.com/${GRAPH_VERSION}/dialog/oauth`,
    tokenUrl: `${GRAPH}/oauth/access_token`,
    scopes: [
      "pages_show_list",
      "pages_read_engagement",
      "pages_manage_posts",
      "instagram_basic",
      "instagram_content_publish",
      "public_profile",
    ],
  };

  async fetchAccount(account: ConnectedAccount): Promise<AccountProfile> {
    const userToken = account.accessToken!;
    const pagesRes = await httpJson<{ data: { id: string; name: string; access_token: string }[] }>(
      `${GRAPH}/me/accounts?fields=id,name,access_token&limit=25&access_token=${encodeURIComponent(userToken)}`
    );
    const pages = (pagesRes.data ?? []).filter((p) => p.access_token);
    for (const page of pages) {
      const res = await httpJson<{ id: string; instagram_business_account?: IgAccount }>(
        `${GRAPH}/${page.id}?fields=instagram_business_account{id,username,name,profile_picture_url}&access_token=${encodeURIComponent(page.access_token)}`
      );
      const ig = res.instagram_business_account;
      if (ig?.id) {
        return {
          externalId: ig.id,
          name: ig.name || ig.username || "Instagram account",
          handle: ig.username ? `@${ig.username}` : null,
          avatarUrl: ig.profile_picture_url ?? null,
          metadata: { pageId: page.id, pageName: page.name, username: ig.username },
          tokens: { accessToken: page.access_token, refreshToken: null, expiresAt: null, scopes: this.config.scopes },
        };
      }
    }
    throw new PlatformError("No Instagram professional account linked to a Facebook Page was found. Link an Instagram business/creator account to a Page, then try again.", { code: "no_ig_account" });
  }

  private async waitForContainer(containerId: string, token: string): Promise<void> {
    for (let i = 0; i < 20; i++) {
      const s = await httpJson<{ status_code?: string; status?: string }>(
        `${GRAPH}/${containerId}?fields=status_code,status&access_token=${encodeURIComponent(token)}`
      );
      const code = s.status_code ?? s.status;
      if (code === "FINISHED" || code === "PUBLISHED") return;
      if (code === "ERROR" || code === "EXPIRED") {
        throw new PlatformError(`Instagram could not process the media (${code}).`, { code: "container_failed" });
      }
      await new Promise((r) => setTimeout(r, 2500));
    }
    throw new PlatformError("Instagram media processing timed out. Try again later.", { code: "timeout", retryable: true });
  }

  async uploadMedia(_account: ConnectedAccount, media: MediaInput[]): Promise<UploadedMedia[]> {
    return media.map((m, i) => ({ providerId: `url-${i}`, kind: m.kind }));
  }

  /** Builds the public URL Instagram will fetch. Requires media ids in metadata (set by worker). */
  private mediaUrl(m: MediaInput & { mediaId?: string }): string {
    if (m.mediaId) return signedMediaUrl(m.mediaId, 3600);
    throw new PlatformError("Media must be stored before publishing to Instagram.", { code: "media_missing" });
  }

  async publishPost(account: ConnectedAccount, content: PostContent): Promise<PublishResult> {
    const token = account.accessToken!;
    const igId = account.externalId;
    const caption = content.caption ?? "";
    const images = content.media.filter((m) => m.kind === "image") as (MediaInput & { mediaId?: string })[];
    const video = content.media.find((m) => m.kind === "video") as (MediaInput & { mediaId?: string }) | undefined;

    const createContainer = async (params: Record<string, string>) => {
      const body = new URLSearchParams({ ...params, access_token: token });
      const res = await httpJson<{ id: string }>(`${GRAPH}/${igId}/media`, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded", "User-Agent": USER_AGENT },
        body: body.toString(),
      });
      if (!res.id) throw new PlatformError("Instagram did not return a container ID.", { code: "provider_error" });
      return res.id;
    };

    const publishContainer = async (creationId: string) => {
      const body = new URLSearchParams({ creation_id: creationId, access_token: token });
      const res = await httpJson<{ id: string }>(`${GRAPH}/${igId}/media_publish`, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded", "User-Agent": USER_AGENT },
        body: body.toString(),
      });
      if (!res.id) throw new PlatformError("Instagram did not confirm the published media.", { code: "not_confirmed" });
      return res.id;
    };

    let mediaId: string | null = null;
    if (video) {
      const container = await createContainer({ media_type: "REELS", video_url: this.mediaUrl(video), caption });
      await this.waitForContainer(container, token);
      mediaId = await publishContainer(container);
    } else if (images.length === 1) {
      const container = await createContainer({ image_url: this.mediaUrl(images[0]), caption });
      await this.waitForContainer(container, token);
      mediaId = await publishContainer(container);
    } else if (images.length > 1) {
      // Carousel: child containers, then a carousel container.
      const childIds: string[] = [];
      for (const img of images) {
        childIds.push(await createContainer({ image_url: this.mediaUrl(img), is_carousel_item: "true" }));
      }
      for (const id of childIds) await this.waitForContainer(id, token);
      const parent = await createContainer({ media_type: "CAROUSEL", children: childIds.join(","), caption });
      await this.waitForContainer(parent, token);
      mediaId = await publishContainer(parent);
    } else {
      throw new PlatformError("Instagram requires at least one image or video.", { code: "media_required" });
    }

    let permalink: string | null = null;
    try {
      const p = await httpJson<{ permalink?: string }>(`${GRAPH}/${mediaId}?fields=permalink&access_token=${encodeURIComponent(token)}`);
      permalink = p.permalink ?? null;
    } catch {
      permalink = null;
    }
    return { externalPostId: mediaId, externalUrl: permalink, providerResponse: { id: mediaId, permalink } };
  }

  async checkPublishingStatus(account: ConnectedAccount, externalPostId: string) {
    try {
      const res = await httpJson<{ id: string }>(`${GRAPH}/${externalPostId}?fields=id&access_token=${encodeURIComponent(account.accessToken!)}`);
      return res.id ? { status: "published" as const } : { status: "failed" as const, error: "Instagram media not found." };
    } catch (e: any) {
      return { status: "failed" as const, error: e?.message ?? "Instagram status check failed." };
    }
  }
}
