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

/** YouTube adapter: resumable video upload through the YouTube Data API v3. */
export class YouTubeAdapter extends BaseOAuthAdapter {
  platform: PlatformId = "youtube";
  displayName = "YouTube";
  protected config = {
    platform: "youtube" as PlatformId,
    authUrl: "https://accounts.google.com/o/oauth2/v2/auth",
    tokenUrl: "https://oauth2.googleapis.com/token",
    scopes: ["https://www.googleapis.com/auth/youtube.upload", "https://www.googleapis.com/auth/youtube.readonly"],
    extraAuthParams: { access_type: "offline", prompt: "consent", include_granted_scopes: "true" },
  };

  async fetchAccount(account: ConnectedAccount): Promise<AccountProfile> {
    const res = await httpJson<any>(
      "https://www.googleapis.com/youtube/v3/channels?part=snippet,contentDetails&mine=true",
      { headers: this.bearer(account) }
    );
    const ch = res?.items?.[0];
    if (!ch?.id) throw new PlatformError("No YouTube channel was found for this Google account. Create a channel first, then try again.", { code: "no_channel" });
    return {
      externalId: String(ch.id),
      name: ch.snippet?.title || "YouTube channel",
      handle: ch.snippet?.customUrl ?? null,
      avatarUrl: ch.snippet?.thumbnails?.default?.url ?? null,
      metadata: { channelTitle: ch.snippet?.title, uploadsPlaylistId: ch.contentDetails?.relatedPlaylists?.uploads },
    };
  }

  async uploadMedia(_account: ConnectedAccount, media: MediaInput[]): Promise<UploadedMedia[]> {
    return media.map((m, i) => ({ providerId: `inline-${i}`, kind: m.kind }));
  }

  async publishPost(account: ConnectedAccount, content: PostContent): Promise<PublishResult> {
    const video = content.media.find((m) => m.kind === "video");
    if (!video) throw new PlatformError("YouTube requires a video file.", { code: "media_required" });
    const title = (content.title || content.caption.split("\n")[0] || "Untitled video").slice(0, 100);
    const privacy = process.env.YOUTUBE_PRIVACY_STATUS || "public";
    const initRes = await fetch(
      "https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${account.accessToken}`,
          "Content-Type": "application/json; charset=UTF-8",
          "X-Upload-Content-Type": video.mimeType,
          "X-Upload-Content-Length": String(video.sizeBytes),
          "User-Agent": USER_AGENT,
        },
        body: JSON.stringify({
          snippet: { title, description: content.caption ?? "", categoryId: "22" },
          status: { privacyStatus: privacy, selfDeclaredMadeForKids: false },
        }),
      }
    );
    if (!initRes.ok) {
      const text = await initRes.text().catch(() => "");
      throw new PlatformError(`YouTube rejected the upload request (${initRes.status}) ${text.slice(0, 200)}`, {
        code: "provider_error",
        retryable: initRes.status === 429 || initRes.status >= 500,
      });
    }
    const uploadUrl = initRes.headers.get("location");
    if (!uploadUrl) throw new PlatformError("YouTube did not return an upload URL.", { code: "provider_error" });
    const put = await fetch(uploadUrl, {
      method: "PUT",
      headers: { "Content-Type": video.mimeType, "Content-Length": String(video.sizeBytes), "User-Agent": USER_AGENT },
      body: new Uint8Array(video.buffer),
    });
    const data = await put.json().catch(() => null);
    if (!put.ok || !data?.id) {
      throw new PlatformError(`YouTube rejected the video (${put.status}) ${data?.error?.message ?? ""}`.trim(), {
        code: "provider_error",
        retryable: put.status === 429 || put.status >= 500,
      });
    }
    const id = String(data.id);
    return { externalPostId: id, externalUrl: `https://www.youtube.com/watch?v=${id}`, providerResponse: { id, privacyStatus: privacy } };
  }

  async checkPublishingStatus(account: ConnectedAccount, externalPostId: string) {
    try {
      const res = await httpJson<any>(`https://www.googleapis.com/youtube/v3/videos?part=id,status&id=${encodeURIComponent(externalPostId)}`, {
        headers: this.bearer(account),
      });
      const item = res?.items?.[0];
      if (!item) return { status: "failed" as const, error: "Video not found on YouTube." };
      if (item.status?.uploadStatus === "failed") return { status: "failed" as const, error: "YouTube reported the upload failed." };
      if (item.status?.uploadStatus === "processed" || item.status?.privacyStatus) return { status: "published" as const };
      return { status: "pending" as const };
    } catch (e: any) {
      return { status: "pending" as const, error: e?.message };
    }
  }
}
