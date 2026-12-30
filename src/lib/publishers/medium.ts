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
import { signedMediaUrl } from "../media";

/** Medium adapter: integration-token authentication and Markdown article publishing. */
export class MediumAdapter implements PublisherAdapter {
  platform: PlatformId = "medium";
  displayName = "Medium";

  isConfigured(): boolean {
    return true;
  }
  missingConfig(): string[] {
    return [];
  }
  authorizeAccount(_ctx: AuthorizeContext): AuthorizeStart {
    return { kind: "unavailable", reason: "Medium uses an integration token, not OAuth. Use the connect form.", missing: [] };
  }

  async connectWithCredentials(input: Record<string, string>): Promise<{ tokens: AccountTokens; profile: AccountProfile }> {
    const token = (input.token ?? "").trim();
    if (token.length < 16) throw new PlatformError("Enter your Medium integration token.", { code: "invalid_input" });
    const me = await httpJson<any>("https://api.medium.com/v1/me", {
      headers: { Authorization: `Bearer ${token}`, "User-Agent": USER_AGENT, Accept: "application/json" },
    }).catch((e) => {
      throw new PlatformError(e instanceof PlatformError && (e.providerStatus === 401 || e.providerStatus === 403) ? "Medium rejected the integration token." : e.message, { code: "auth_error" });
    });
    const d = me?.data;
    if (!d?.id) throw new PlatformError("Medium did not return an author profile.", { code: "no_profile" });
    return {
      tokens: { accessToken: token, refreshToken: null, expiresAt: null, scopes: [] },
      profile: {
        externalId: String(d.id),
        name: d.name || (d.username ? `@${d.username}` : "Medium author"),
        handle: d.username ? `@${d.username}` : null,
        avatarUrl: d.imageUrl ?? null,
        metadata: { authorId: d.id, username: d.username ?? null },
      },
    };
  }

  async fetchAccount(account: ConnectedAccount): Promise<AccountProfile> {
    const me = await httpJson<any>("https://api.medium.com/v1/me", {
      headers: { Authorization: `Bearer ${account.accessToken}`, "User-Agent": USER_AGENT, Accept: "application/json" },
    });
    const d = me?.data;
    if (!d?.id) throw new PlatformError("Medium did not return an author profile.", { code: "no_profile" });
    return {
      externalId: String(d.id),
      name: d.name || (d.username ? `@${d.username}` : "Medium author"),
      handle: d.username ? `@${d.username}` : null,
      avatarUrl: d.imageUrl ?? null,
      metadata: { authorId: d.id, username: d.username ?? null },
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

  async refreshToken(): Promise<AccountTokens | null> {
    return null;
  }

  validateContent(content: PostContent): ValidationIssue[] {
    return validateContentForPlatform("medium", content);
  }

  async uploadMedia(_account: ConnectedAccount, media: MediaInput[]): Promise<UploadedMedia[]> {
    return media.map((m, i) => ({ providerId: `url-${i}`, kind: m.kind }));
  }

  async publishPost(account: ConnectedAccount, content: PostContent): Promise<PublishResult> {
    const authorId = account.metadata.authorId ?? account.externalId;
    const title = (content.title || content.caption.split("\n")[0] || "Untitled").slice(0, 120);
    const images = content.media.filter((m) => m.kind === "image") as (MediaInput & { mediaId?: string })[];
    let markdown = content.caption ?? "";
    for (const img of images) {
      if (img.mediaId) markdown += `\n\n![${img.fileName}](${signedMediaUrl(img.mediaId, 86400)})`;
    }
    if (content.linkUrl && !markdown.includes(content.linkUrl)) markdown += `\n\n[Read more](${content.linkUrl})`;
    const tags = Array.from(new Set((content.caption.match(/#([\p{L}\p{N}_]+)/gu) ?? []).map((t) => t.slice(1)))).slice(0, 5);
    const res = await httpJson<any>(`https://api.medium.com/v1/users/${encodeURIComponent(authorId)}/posts`, {
      method: "POST",
      headers: { Authorization: `Bearer ${account.accessToken}`, "Content-Type": "application/json", Accept: "application/json", "User-Agent": USER_AGENT },
      body: JSON.stringify({ title, contentFormat: "markdown", content: markdown, tags, publishStatus: "public" }),
    });
    const d = res?.data;
    if (!d?.id) throw new PlatformError("Medium did not confirm the article.", { code: "not_confirmed" });
    return { externalPostId: String(d.id), externalUrl: d.url ?? null, providerResponse: { id: d.id, url: d.url } };
  }

  async checkPublishingStatus(_account: ConnectedAccount, externalPostId: string) {
    return externalPostId ? { status: "published" as const } : { status: "failed" as const, error: "No article id" };
  }

  async disconnectAccount(_account: ConnectedAccount): Promise<void> {}
}
