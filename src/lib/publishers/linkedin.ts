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

const LINKEDIN_VERSION = "202411";

/** LinkedIn adapter: publishes text and image posts as the signed-in member. */
export class LinkedInAdapter extends BaseOAuthAdapter {
  platform: PlatformId = "linkedin";
  displayName = "LinkedIn";
  protected supportsRefresh = false; // LinkedIn refresh tokens require special approval
  protected config = {
    platform: "linkedin" as PlatformId,
    authUrl: "https://www.linkedin.com/oauth/v2/authorization",
    tokenUrl: "https://www.linkedin.com/oauth/v2/accessToken",
    scopes: ["openid", "profile", "w_member_social"],
  };

  private headers(account: ConnectedAccount): Record<string, string> {
    return {
      ...this.bearer(account),
      "LinkedIn-Version": LINKEDIN_VERSION,
      "X-Restli-Protocol-Version": "2.0.0",
      "Content-Type": "application/json",
      "User-Agent": USER_AGENT,
    };
  }

  async fetchAccount(account: ConnectedAccount): Promise<AccountProfile> {
    const res = await httpJson<any>("https://api.linkedin.com/v2/userinfo", { headers: this.bearer(account) });
    if (!res?.sub) throw new PlatformError("LinkedIn did not return a profile.", { code: "no_profile" });
    const name = res.name || [res.given_name, res.family_name].filter(Boolean).join(" ") || "LinkedIn member";
    return {
      externalId: String(res.sub),
      name,
      handle: res.email ?? null,
      avatarUrl: res.picture ?? null,
      metadata: { name },
    };
  }

  async uploadMedia(account: ConnectedAccount, media: MediaInput[]): Promise<UploadedMedia[]> {
    const uploaded: UploadedMedia[] = [];
    for (const m of media) {
      if (m.kind === "video") {
        throw new PlatformError("Video upload is not supported by this LinkedIn adapter yet.", { code: "unsupported_media" });
      }
      const init = await httpJson<any>("https://api.linkedin.com/rest/images?action=initializeUpload", {
        method: "POST",
        headers: this.headers(account),
        body: JSON.stringify({ initializeUploadRequest: { owner: `urn:li:person:${account.externalId}` } }),
      });
      const uploadUrl = init?.value?.uploadUrl;
      const imageUrn = init?.value?.image;
      if (!uploadUrl || !imageUrn) throw new PlatformError("LinkedIn did not return an upload URL.", { code: "media_upload_failed" });
      const put = await fetch(uploadUrl, {
        method: "PUT",
        headers: { Authorization: `Bearer ${account.accessToken}`, "Content-Type": m.mimeType } as Record<string, string>,
        body: new Uint8Array(m.buffer),
      });
      if (!put.ok) throw new PlatformError(`LinkedIn media upload failed (${put.status}).`, { code: "media_upload_failed" });
      uploaded.push({ providerId: imageUrn, kind: "image" });
    }
    return uploaded;
  }

  async publishPost(account: ConnectedAccount, content: PostContent): Promise<PublishResult> {
    const author = `urn:li:person:${account.externalId}`;
    const uploaded = content.media.length ? await this.uploadMedia(account, content.media) : [];
    let commentary = content.caption ?? "";
    if (content.linkUrl && !commentary.includes(content.linkUrl)) commentary = `${commentary}\n\n${content.linkUrl}`.trim();
    const body: Record<string, unknown> = {
      author,
      commentary,
      visibility: "PUBLIC",
      distribution: { feedDistribution: "MAIN_FEED", targetEntities: [], thirdPartyDistributionChannels: [] },
      lifecycleState: "PUBLISHED",
      isReshareDisabledByAuthor: false,
    };
    if (uploaded.length === 1) {
      body.content = { media: { id: uploaded[0].providerId, altText: content.title || "Image" } };
    } else if (uploaded.length > 1) {
      body.content = { multiImage: { images: uploaded.map((u, i) => ({ id: u.providerId, altText: `${content.title || "Image"} ${i + 1}` })) } };
    }
    const res = await fetch("https://api.linkedin.com/rest/posts", {
      method: "POST",
      headers: this.headers(account),
      body: JSON.stringify(body),
    });
    const postId = res.headers.get("x-restli-id");
    if (!res.ok || !postId) {
      const text = await res.text().catch(() => "");
      throw new PlatformError(`LinkedIn rejected the post (${res.status})${text ? `: ${text.slice(0, 200)}` : ""}`, {
        code: res.status === 401 || res.status === 403 ? "auth_error" : "provider_error",
        providerStatus: res.status,
        retryable: res.status === 429 || res.status >= 500,
      });
    }
    return { externalPostId: postId, externalUrl: `https://www.linkedin.com/feed/update/${postId}`, providerResponse: { id: postId } };
  }
}
