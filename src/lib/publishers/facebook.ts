import { BaseOAuthAdapter, httpJson, USER_AGENT } from "./base";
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

export const GRAPH_VERSION = "v21.0";
export const GRAPH_BASE = `https://graph.facebook.com/${GRAPH_VERSION}`;

export type FacebookPage = { id: string; name: string; access_token: string; picture?: { data?: { url?: string } } };

/** Facebook Pages adapter. Publishes to the first Page returned by /me/accounts. */
export class FacebookAdapter extends BaseOAuthAdapter {
  platform: PlatformId = "facebook";
  displayName = "Facebook";
  protected supportsRefresh = false; // Page tokens are long-lived and have no refresh grant
  protected config = {
    platform: "facebook" as PlatformId,
    authUrl: `https://www.facebook.com/${GRAPH_VERSION}/dialog/oauth`,
    tokenUrl: `${GRAPH_BASE}/oauth/access_token`,
    scopes: ["pages_show_list", "pages_read_engagement", "pages_manage_posts", "public_profile"],
  };

  async fetchAccount(account: ConnectedAccount): Promise<AccountProfile> {
    const pagesRes = await httpJson<{ data: FacebookPage[] }>(
      `${GRAPH_BASE}/me/accounts?fields=id,name,access_token,picture{url}&limit=25&access_token=${encodeURIComponent(account.accessToken!)}`
    );
    const pages = (pagesRes.data ?? []).filter((p) => p.access_token);
    if (pages.length === 0) {
      throw new PlatformError("No Facebook Page with posting permission was found. Create a Page or grant pages_manage_posts access, then try again.", { code: "no_page" });
    }
    const page = pages[0];
    const pageMeta = await httpJson<{ id: string; name: string; picture?: { data?: { url?: string } } }>(
      `${GRAPH_BASE}/${page.id}?fields=id,name,picture{url}&access_token=${encodeURIComponent(page.access_token)}`
    );
    return {
      externalId: page.id,
      name: pageMeta.name || page.name,
      handle: null,
      avatarUrl: pageMeta.picture?.data?.url ?? null,
      metadata: {
        pageId: page.id,
        pageName: page.name,
        availablePages: pages.map((p) => ({ id: p.id, name: p.name })),
      },
      tokens: {
        accessToken: page.access_token,
        refreshToken: null,
        expiresAt: null,
        scopes: this.config.scopes,
      },
    };
  }

  async uploadMedia(_account: ConnectedAccount, media: MediaInput[]): Promise<UploadedMedia[]> {
    // Facebook uploads media inline during publishPost.
    return media.map((m, i) => ({ providerId: `inline-${i}`, kind: m.kind }));
  }

  private async uploadUnpublishedPhoto(pageId: string, token: string, m: MediaInput): Promise<string> {
    const form = new FormData();
    form.set("published", "false");
    form.set("source", new Blob([new Uint8Array(m.buffer)], { type: m.mimeType }), m.fileName);
    const res = await httpJson<{ id: string }>(`${GRAPH_BASE}/${pageId}/photos`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "User-Agent": USER_AGENT },
      body: form,
    });
    if (!res.id) throw new PlatformError("Facebook did not return a photo ID.", { code: "provider_error" });
    return res.id;
  }

  async publishPost(account: ConnectedAccount, content: PostContent): Promise<PublishResult> {
    const token = account.accessToken!;
    const pageId = account.externalId;
    const caption = content.caption ?? "";
    const video = content.media.find((m) => m.kind === "video");
    const images = content.media.filter((m) => m.kind === "image");

    let postId: string | null = null;
    if (video) {
      const form = new FormData();
      form.set("description", caption);
      form.set("source", new Blob([new Uint8Array(video.buffer)], { type: video.mimeType }), video.fileName);
      const res = await httpJson<{ id: string }>(`${GRAPH_BASE}/${pageId}/videos`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "User-Agent": USER_AGENT },
        body: form,
      });
      postId = res.id ?? null;
    } else if (images.length === 1) {
      const form = new FormData();
      form.set("caption", content.linkUrl ? `${caption}\n${content.linkUrl}`.trim() : caption);
      form.set("published", "true");
      form.set("source", new Blob([new Uint8Array(images[0].buffer)], { type: images[0].mimeType }), images[0].fileName);
      const res = await httpJson<{ id: string; post_id?: string }>(`${GRAPH_BASE}/${pageId}/photos`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "User-Agent": USER_AGENT },
        body: form,
      });
      postId = res.post_id ?? res.id ?? null;
    } else if (images.length > 1) {
      const ids: string[] = [];
      for (const img of images) ids.push(await this.uploadUnpublishedPhoto(pageId, token, img));
      const res = await httpJson<{ id: string }>(`${GRAPH_BASE}/${pageId}/feed`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", "User-Agent": USER_AGENT },
        body: JSON.stringify({ message: caption, attached_media: ids.map((id) => ({ media_fbid: id })) }),
      });
      postId = res.id ?? null;
    } else {
      const body: Record<string, string> = { message: caption || " " };
      if (content.linkUrl) body.link = content.linkUrl;
      const res = await httpJson<{ id: string }>(`${GRAPH_BASE}/${pageId}/feed`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", "User-Agent": USER_AGENT },
        body: JSON.stringify(body),
      });
      postId = res.id ?? null;
    }

    if (!postId) throw new PlatformError("Facebook did not confirm the post with an ID.", { code: "not_confirmed" });
    return { externalPostId: postId, externalUrl: `https://www.facebook.com/${postId}`, providerResponse: { id: postId } };
  }

  async checkPublishingStatus(account: ConnectedAccount, externalPostId: string) {
    try {
      const res = await httpJson<{ id: string; is_published?: boolean }>(
        `${GRAPH_BASE}/${externalPostId}?fields=id,is_published&access_token=${encodeURIComponent(account.accessToken!)}`
      );
      if (res.is_published === false) return { status: "pending" as const };
      return { status: "published" as const };
    } catch (e: any) {
      return { status: "failed" as const, error: e?.message ?? "Post status check failed." };
    }
  }
}
