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

/** Accepts @name, name, a t.me link, or a numeric chat ID. Returns @name or the numeric ID. */
export function normalizeTelegramChatId(input: string): string {
  let chat = (input ?? "").trim();
  chat = chat.replace(/^https?:\/\/(www\.)?(t|telegram)\.me\//i, "");
  chat = chat.replace(/^(t|telegram)\.me\//i, "");
  chat = chat.replace(/^@+/, "");
  chat = chat.split(/[/?#\s]/)[0] ?? "";
  if (!chat) return "";
  if (/^-?\d+$/.test(chat)) return chat;
  return `@${chat}`;
}

export function normalizeBotToken(input: string): string {
  return (input ?? "").replace(/\s+/g, "");
}

/** Telegram adapter: connects a bot to a channel/group and posts through the Bot API. */
export class TelegramAdapter implements PublisherAdapter {
  platform: PlatformId = "telegram";
  displayName = "Telegram";

  isConfigured(): boolean {
    return true; // no app-level credentials: each user connects their own bot
  }
  missingConfig(): string[] {
    return [];
  }
  authorizeAccount(_ctx: AuthorizeContext): AuthorizeStart {
    return { kind: "unavailable", reason: "Telegram uses a bot token, not OAuth. Use the connect form.", missing: [] };
  }

  async connectWithCredentials(input: Record<string, string>): Promise<{ tokens: AccountTokens; profile: AccountProfile }> {
    const botToken = normalizeBotToken(input.botToken ?? "");
    const rawChat = (input.chatId ?? "").trim();
    const chatId = normalizeTelegramChatId(rawChat);
    if (!/^\d{5,}:[A-Za-z0-9_-]{20,}$/.test(botToken)) {
      throw new PlatformError("That does not look like a Telegram bot token (format: 123456789:ABC...). Copy the token from @BotFather again.", { code: "invalid_input" });
    }
    if (!chatId) throw new PlatformError("Enter the channel @username, a t.me link, or the chat ID.", { code: "invalid_input" });
    if (chatId === "@+" || chatId.startsWith("@+") || chatId.startsWith("@joinchat")) {
      throw new PlatformError("Private invite links do not work here. Use the channel @username (make the channel public) or the numeric chat ID.", { code: "invalid_input" });
    }
    const me = await httpJson<any>(`https://api.telegram.org/bot${botToken}/getMe`, { headers: { "User-Agent": USER_AGENT } }).catch((e) => {
      if (e instanceof PlatformError && e.providerStatus === 401) {
        throw new PlatformError("Telegram rejected the bot token. Copy the token from @BotFather again.", { code: "auth_error" });
      }
      if (e instanceof PlatformError && e.code === "network_error") {
        throw new PlatformError("Could not reach Telegram. Check the server's internet connection and try again.", { code: "network_error", retryable: true });
      }
      throw e;
    });
    if (!me?.ok) throw new PlatformError("Telegram rejected the bot token. Copy the token from @BotFather again.", { code: "auth_error" });
    const chat = await httpJson<any>(
      `https://api.telegram.org/bot${botToken}/getChat?chat_id=${encodeURIComponent(chatId)}`,
      { headers: { "User-Agent": USER_AGENT } }
    ).catch((e) => {
      if (e instanceof PlatformError && e.code === "network_error") {
        throw new PlatformError("Could not reach Telegram. Check the server's internet connection and try again.", { code: "network_error", retryable: true });
      }
      throw new PlatformError(`Telegram could not find that chat. Add the bot (@${me.result?.username}) to the channel or group as an admin first, and check the @username or chat ID.`, { code: "no_chat" });
    });
    if (!chat?.ok || !chat.result?.id) throw new PlatformError("Telegram could not find that chat.", { code: "no_chat" });
    const c = chat.result;
    return {
      tokens: { accessToken: botToken, refreshToken: null, expiresAt: null, scopes: [] },
      profile: {
        externalId: String(c.id),
        name: c.title || c.username || `Chat ${c.id}`,
        handle: c.username ? `@${c.username}` : null,
        avatarUrl: null,
        metadata: { chatId: String(c.id), chatType: c.type, chatUsername: c.username ?? null, botUsername: me.result?.username ?? null },
      },
    };
  }

  async fetchAccount(account: ConnectedAccount): Promise<AccountProfile> {
    const token = account.accessToken!;
    const chatId = account.metadata.chatId ?? account.externalId;
    const chat = await httpJson<any>(`https://api.telegram.org/bot${token}/getChat?chat_id=${encodeURIComponent(chatId)}`, {
      headers: { "User-Agent": USER_AGENT },
    });
    if (!chat?.ok) throw new PlatformError("Telegram rejected the bot token or chat.", { code: "auth_error" });
    const c = chat.result;
    return {
      externalId: String(c.id),
      name: c.title || c.username || `Chat ${c.id}`,
      handle: c.username ? `@${c.username}` : null,
      avatarUrl: null,
      metadata: { chatId: String(c.id), chatType: c.type, chatUsername: c.username ?? null },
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
    return validateContentForPlatform("telegram", content);
  }

  async uploadMedia(_account: ConnectedAccount, media: MediaInput[]): Promise<UploadedMedia[]> {
    return media.map((m, i) => ({ providerId: `inline-${i}`, kind: m.kind }));
  }

  async publishPost(account: ConnectedAccount, content: PostContent): Promise<PublishResult> {
    const token = account.accessToken!;
    const chatId = account.metadata.chatId ?? account.externalId;
    const base = `https://api.telegram.org/bot${token}`;
    const caption = content.linkUrl && !content.caption.includes(content.linkUrl) ? `${content.caption}\n${content.linkUrl}`.trim() : content.caption ?? "";
    const images = content.media.filter((m) => m.kind === "image");
    const video = content.media.find((m) => m.kind === "video");
    let data: any;

    if (video) {
      const form = new FormData();
      form.set("chat_id", chatId);
      form.set("caption", caption.slice(0, 1024));
      form.set("supports_streaming", "true");
      form.set("video", new Blob([new Uint8Array(video.buffer)], { type: video.mimeType || "video/mp4" }), video.fileName);
      data = await httpJson(`${base}/sendVideo`, { method: "POST", body: form, headers: { "User-Agent": USER_AGENT } });
    } else if (images.length === 1) {
      const form = new FormData();
      form.set("chat_id", chatId);
      form.set("caption", caption.slice(0, 1024));
      form.set("photo", new Blob([new Uint8Array(images[0].buffer)], { type: images[0].mimeType }), images[0].fileName);
      data = await httpJson(`${base}/sendPhoto`, { method: "POST", body: form, headers: { "User-Agent": USER_AGENT } });
    } else if (images.length > 1) {
      const form = new FormData();
      form.set("chat_id", chatId);
      const mediaJson = images.map((m, i) => ({
        type: "photo",
        media: `attach://file${i}`,
        ...(i === 0 ? { caption: caption.slice(0, 1024) } : {}),
      }));
      form.set("media", JSON.stringify(mediaJson));
      images.forEach((m, i) => form.set(`file${i}`, new Blob([new Uint8Array(m.buffer)], { type: m.mimeType }), m.fileName));
      data = await httpJson(`${base}/sendMediaGroup`, { method: "POST", body: form, headers: { "User-Agent": USER_AGENT } });
    } else {
      data = await httpJson(`${base}/sendMessage`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "User-Agent": USER_AGENT },
        body: JSON.stringify({ chat_id: chatId, text: caption }),
      });
    }

    const result = Array.isArray(data?.result) ? data.result[0] : data?.result;
    if (!data?.ok || !result?.message_id) throw new PlatformError("Telegram did not confirm the message.", { code: "not_confirmed" });
    const username = account.metadata.chatUsername;
    return {
      externalPostId: String(result.message_id),
      externalUrl: username ? `https://t.me/${username}/${result.message_id}` : null,
      providerResponse: { message_id: result.message_id },
    };
  }

  async checkPublishingStatus(_account: ConnectedAccount, externalPostId: string) {
    // Bot API messages are confirmed synchronously by the send call; there is no later status endpoint.
    return externalPostId ? { status: "published" as const } : { status: "failed" as const, error: "No message id" };
  }

  async disconnectAccount(_account: ConnectedAccount): Promise<void> {
    // The bot token is simply deleted from storage.
  }
}
