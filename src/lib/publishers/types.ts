import type { PlatformId } from "../platforms";

export type MediaInput = {
  fileName: string;
  mimeType: string;
  kind: "image" | "video";
  buffer: Buffer;
  sizeBytes: number;
};

export type PostContent = {
  caption: string;
  title?: string;
  linkUrl?: string | null;
  media: MediaInput[];
};

export type ValidationIssue = { code: string; message: string; severity: "error" | "warning" };

export type ConnectedAccount = {
  id: string;
  workspaceId: string;
  platform: PlatformId;
  accountName: string;
  accountHandle: string | null;
  externalId: string;
  accessToken: string | null;
  refreshToken: string | null;
  tokenExpiresAt: string | null;
  metadata: Record<string, any>;
};

export type AccountTokens = {
  accessToken: string;
  refreshToken?: string | null;
  expiresAt?: string | null;
  scopes?: string[];
};

export type AccountProfile = {
  externalId: string;
  name: string;
  handle?: string | null;
  avatarUrl?: string | null;
  metadata?: Record<string, any>;
  /** Some providers (e.g. Facebook Pages) issue a different token for publishing. */
  tokens?: AccountTokens;
};

export type PublishResult = {
  externalPostId: string;
  externalUrl?: string | null;
  /** Raw provider response, already stripped of secrets by the adapter. */
  providerResponse?: unknown;
};

export type UploadedMedia = {
  providerId: string;
  kind: "image" | "video";
  meta?: Record<string, unknown>;
};

export type AuthorizeContext = {
  redirectUri: string;
  state: string;
  codeChallenge?: string;
};

export type AuthorizeStart =
  | { kind: "redirect"; url: string }
  | { kind: "unavailable"; reason: string; missing: string[] };

/**
 * Standard publishing adapter contract. Every platform implements all eight
 * operations, either directly or through BaseOAuthAdapter defaults.
 */
export interface PublisherAdapter {
  platform: PlatformId;
  displayName: string;
  /** true when every required app credential is present in the environment. */
  isConfigured(): boolean;
  missingConfig(): string[];
  authorizeAccount(ctx: AuthorizeContext): AuthorizeStart;
  /** OAuth code exchange (OAuth platforms only). */
  exchangeCode?(params: { code: string; redirectUri: string; codeVerifier?: string }): Promise<AccountTokens>;
  /** Resolve the connected account identity from tokens (OAuth) or run after credential validation. */
  fetchAccount(account: ConnectedAccount): Promise<AccountProfile>;
  /** Validate and connect a credentials-based account (Telegram, Medium, Bluesky). */
  connectWithCredentials?(input: Record<string, string>): Promise<{ tokens: AccountTokens; profile: AccountProfile }>;
  validateConnection(account: ConnectedAccount): Promise<{ ok: boolean; error?: string; profile?: Partial<AccountProfile> }>;
  /** Returns refreshed tokens, or null when the platform does not support refresh. */
  refreshToken(account: ConnectedAccount): Promise<AccountTokens | null>;
  validateContent(content: PostContent): ValidationIssue[];
  uploadMedia(account: ConnectedAccount, media: MediaInput[]): Promise<UploadedMedia[]>;
  publishPost(account: ConnectedAccount, content: PostContent): Promise<PublishResult>;
  checkPublishingStatus(account: ConnectedAccount, externalPostId: string): Promise<{ status: "published" | "pending" | "failed"; error?: string }>;
  disconnectAccount(account: ConnectedAccount): Promise<void>;
}

export class PlatformError extends Error {
  code: string;
  retryable: boolean;
  providerStatus?: number;
  constructor(message: string, opts: { code?: string; retryable?: boolean; providerStatus?: number } = {}) {
    super(message);
    this.name = "PlatformError";
    this.code = opts.code ?? "platform_error";
    this.retryable = opts.retryable ?? false;
    this.providerStatus = opts.providerStatus;
  }
}
