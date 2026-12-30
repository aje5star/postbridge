import { httpJson, USER_AGENT } from "./base";
import {
  PlatformError,
  type AccountProfile,
  type AccountTokens,
  type AuthorizeContext,
  type AuthorizeStart,
  type ConnectedAccount,
  type MediaInput,
  type PostContent,
  type PublishResult,
  type PublisherAdapter,
  type UploadedMedia,
  type ValidationIssue,
} from "./types";
import type { PlatformId } from "../platforms";
import { validateContentForPlatform } from "../validation";

function pds(account?: ConnectedAccount): string {
  return (account?.metadata?.service as string | undefined) || process.env.BLUESKY_SERVICE || "https://bsky.social";
}

/** Accepts a handle, @handle, or profile URL and returns the bare handle. */
export function normalizeBlueskyHandle(input: string): string {
  let handle = (input ?? "").trim().toLowerCase();
  handle = handle.replace(/^https?:\/\/(www\.)?bsky\.app\/profile\//, "");
  handle = handle.replace(/^bsky\.app\/profile\//, "");
  handle = handle.replace(/^@+/, "");
  handle = handle.split(/[/?#\s]/)[0] ?? "";
  return handle.trim();
}

/** Bluesky shows app passwords with spaces; remove all whitespace. */
export function normalizeAppPassword(input: string): string {
  return (input ?? "").replace(/\s+/g, "");
}

/** Bluesky adapter using the AT Protocol with an app password. */
export class BlueskyAdapter implements PublisherAdapter {
  platform: PlatformId = "bluesky";
  displayName = "Bluesky";

  isConfigured(): boolean {
    return true;
  }
  missingConfig(): string[] {
    return [];
  }
  authorizeAccount(_ctx: AuthorizeContext): AuthorizeStart {
    return { kind: "unavailable", reason: "Bluesky uses handle + app password, not OAuth. Use the connect form.", missing: [] };
  }

  async connectWithCredentials(input: Record<string, string>): Promise<{ tokens: AccountTokens; profile: AccountProfile }> {
    const identifier = normalizeBlueskyHandle(input.handle ?? "");
    const password = normalizeAppPassword(input.appPassword ?? "");
    if (!identifier) throw new PlatformError("Enter your Bluesky handle (for example you.bsky.social).", { code: "invalid_input" });
    if (!/^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$/.test(identifier) || !identifier.includes(".")) {
      throw new PlatformError("That does not look like a Bluesky handle. Use the form you.bsky.social.", { code: "invalid_input" });
    }
    if (!password) throw new PlatformError("Enter a Bluesky app password (it looks like xxxx-xxxx-xxxx-xxxx).", { code: "invalid_input" });
    const service = process.env.BLUESKY_SERVICE || "https://bsky.social";
    const session = await httpJson<any>(`${service}/xrpc/com.atproto.server.createSession`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "User-Agent": USER_AGENT },
      body: JSON.stringify({ identifier, password }),
    }).catch((e) => {
      if (e instanceof PlatformError && e.providerStatus === 401) {
        throw new PlatformError("Bluesky rejected the handle or app password. Use an app password from Settings → App passwords, not your main password.", { code: "auth_error" });
      }
      if (e instanceof PlatformError && e.providerStatus === 400) {
        throw new PlatformError("Bluesky could not find that handle. Check the spelling, or use the full handle like you.bsky.social.", { code: "auth_error" });
      }
      if (e instanceof PlatformError && e.code === "network_error") {
        throw new PlatformError("Could not reach Bluesky. Check the server's internet connection and try again.", { code: "network_error", retryable: true });
      }
      throw e;
    });
    if (!session?.accessJwt || !session?.did) throw new PlatformError("Bluesky did not return a session.", { code: "auth_error" });
    const expiresAt = new Date(Date.now() + 110 * 60 * 1000).toISOString(); // access JWTs last ~2h
    return {
      tokens: { accessToken: session.accessJwt, refreshToken: session.refreshJwt ?? null, expiresAt, scopes: [] },
      profile: {
        externalId: String(session.did),
        name: session.displayName || `@${session.handle}`,
        handle: `@${session.handle}`,
        avatarUrl: session.avatar ?? null,
        metadata: { did: session.did, handle: session.handle, service, refreshJwt: session.refreshJwt ?? null },
      },
    };
  }

  async fetchAccount(account: ConnectedAccount): Promise<AccountProfile> {
    const session = await httpJson<any>(`${pds(account)}/xrpc/com.atproto.server.getSession`, {
      headers: { ...this.bearer(account), "User-Agent": USER_AGENT },
    });
    if (!session?.did) throw new PlatformError("Bluesky rejected the session.", { code: "auth_error" });
    let displayName: string | undefined;
    try {
      const profile = await httpJson<any>(
        `${pds(account)}/xrpc/app.bsky.actor.getProfile?actor=${encodeURIComponent(session.did)}`,
        { headers: { "User-Agent": USER_AGENT } }
      );
      displayName = profile?.displayName;
    } catch {
      /* optional */
    }
    return {
      externalId: String(session.did),
      name: displayName || `@${session.handle}`,
      handle: `@${session.handle}`,
      avatarUrl: null,
      metadata: { did: session.did, handle: session.handle, service: pds(account) },
    };
  }

  async validateConnection(account: ConnectedAccount) {
    try {
      const profile = await this.fetchAccount(account);
      return { ok: true, profile };
    } catch (e: any) {
      return { ok: false, error: e?.message ?? "Connection check failed." };
    }
  }

  async refreshToken(account: ConnectedAccount): Promise<AccountTokens | null> {
    const refreshJwt = account.refreshToken;
    if (!refreshJwt) return null;
    const res = await httpJson<any>(`${pds(account)}/xrpc/com.atproto.server.refreshSession`, {
      method: "POST",
      headers: { Authorization: `Bearer ${refreshJwt}`, "User-Agent": USER_AGENT },
    });
    if (!res?.accessJwt) throw new PlatformError("Bluesky did not return a refreshed session.", { code: "refresh_failed" });
    return {
      accessToken: res.accessJwt,
      refreshToken: res.refreshJwt ?? refreshJwt,
      expiresAt: new Date(Date.now() + 110 * 60 * 1000).toISOString(),
    };
  }

  validateContent(content: PostContent): ValidationIssue[] {
    return validateContentForPlatform("bluesky", content);
  }

  private bearer(account: ConnectedAccount): Record<string, string> {
    if (!account.accessToken) throw new PlatformError("Bluesky session is missing. Reconnect the account.", { code: "auth_error" });
    return { Authorization: `Bearer ${account.accessToken}` };
  }

  private async uploadBlob(account: ConnectedAccount, m: MediaInput): Promise<any> {
    const res = await fetch(`${pds(account)}/xrpc/com.atproto.repo.uploadBlob`, {
      method: "POST",
      headers: { ...this.bearer(account), "Content-Type": m.mimeType, "User-Agent": USER_AGENT },
      body: new Uint8Array(m.buffer),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok || !data?.blob) {
      throw new PlatformError(`Bluesky media upload failed (${res.status}).`, { code: "media_upload_failed", retryable: res.status >= 500 || res.status === 429 });
    }
    return data.blob;
  }

  async uploadMedia(account: ConnectedAccount, media: MediaInput[]): Promise<UploadedMedia[]> {
    const out: UploadedMedia[] = [];
    for (const m of media) {
      const blob = await this.uploadBlob(account, m);
      out.push({ providerId: "blob", kind: m.kind, meta: { blob } });
    }
    return out;
  }

  async publishPost(account: ConnectedAccount, content: PostContent): Promise<PublishResult> {
    const did = account.metadata.did ?? account.externalId;
    const handle = account.metadata.handle as string | undefined;
    let text = content.caption ?? "";
    const images = content.media.filter((m) => m.kind === "image");
    const video = content.media.find((m) => m.kind === "video");
    if (content.linkUrl && !text.includes(content.linkUrl)) text = `${text}\n${content.linkUrl}`.trim();

    const record: Record<string, any> = {
      $type: "app.bsky.feed.post",
      text,
      createdAt: new Date().toISOString(),
      langs: ["en"],
    };

    // Rich-text facets for links so URLs are clickable.
    const facets: any[] = [];
    const urlRegex = /https?:\/\/[^\s]+/g;
    let match: RegExpExecArray | null;
    while ((match = urlRegex.exec(text)) !== null) {
      const url = match[0].replace(/[.,;:!?)]+$/, "");
      facets.push({
        index: { byteStart: Buffer.byteLength(text.slice(0, match.index)), byteEnd: Buffer.byteLength(text.slice(0, match.index + url.length)) },
        features: [{ $type: "app.bsky.richtext.facet#link", uri: url }],
      });
    }
    if (facets.length) record.facets = facets;

    if (video) {
      const blob = await this.uploadBlob(account, video);
      record.embed = { $type: "app.bsky.embed.video", video: blob, alt: content.title || "Video" };
    } else if (images.length > 0) {
      const uploaded = [];
      for (const img of images) uploaded.push({ alt: content.title || "Image", image: await this.uploadBlob(account, img) });
      record.embed = { $type: "app.bsky.embed.images", images: uploaded };
    } else if (content.linkUrl) {
      record.embed = {
        $type: "app.bsky.embed.external",
        external: { uri: content.linkUrl, title: content.title || content.linkUrl, description: (content.caption ?? "").slice(0, 300) },
      };
    }

    const res = await httpJson<any>(`${pds(account)}/xrpc/com.atproto.repo.createRecord`, {
      method: "POST",
      headers: { ...this.bearer(account), "Content-Type": "application/json", "User-Agent": USER_AGENT },
      body: JSON.stringify({ repo: did, collection: "app.bsky.feed.post", record }),
    });
    if (!res?.uri) throw new PlatformError("Bluesky did not confirm the post.", { code: "not_confirmed" });
    const rkey = String(res.uri).split("/").pop();
    const url = handle ? `https://bsky.app/profile/${handle}/post/${rkey}` : `https://bsky.app/profile/${did}/post/${rkey}`;
    return { externalPostId: String(res.uri), externalUrl: url, providerResponse: { uri: res.uri, cid: res.cid } };
  }

  async checkPublishingStatus(account: ConnectedAccount, externalPostId: string) {
    try {
      const did = account.metadata.did ?? account.externalId;
      const rkey = String(externalPostId).split("/").pop();
      const res = await httpJson<any>(
        `${pds(account)}/xrpc/com.atproto.repo.getRecord?repo=${encodeURIComponent(did)}&collection=app.bsky.feed.post&rkey=${encodeURIComponent(rkey!)}`,
        { headers: { "User-Agent": USER_AGENT } }
      );
      return res?.uri ? { status: "published" as const } : { status: "failed" as const, error: "Post not found on Bluesky." };
    } catch (e: any) {
      return { status: "pending" as const, error: e?.message };
    }
  }

  async disconnectAccount(_account: ConnectedAccount): Promise<void> {
    try {
      if (_account.refreshToken) {
        await fetch(`${pds(_account)}/xrpc/com.atproto.server.deleteSession`, {
          method: "POST",
          headers: { Authorization: `Bearer ${_account.refreshToken}`, "User-Agent": USER_AGENT },
        }).catch(() => {});
      }
    } catch {
      /* best effort */
    }
  }
}
