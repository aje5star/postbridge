import { PLATFORMS, type PlatformId } from "../platforms";
import { validateContentForPlatform } from "../validation";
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

export const USER_AGENT = "PostBridge/1.0 (+https://postbridge.app)";

/** Small fetch wrapper that turns provider errors into safe, readable PlatformErrors. */
export async function httpJson<T = any>(
  url: string,
  init: RequestInit = {},
  opts: { retryableStatuses?: number[] } = {}
): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, { ...init, signal: AbortSignal.timeout(30_000) });
  } catch (e: any) {
    throw new PlatformError(`Network error while contacting the platform: ${e?.message ?? "request failed"}`, {
      code: "network_error",
      retryable: true,
    });
  }
  const text = await res.text();
  let data: any = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }
  if (!res.ok) {
    const providerMessage = extractProviderError(data, text);
    const retryable = res.status === 429 || res.status >= 500 || (opts.retryableStatuses ?? []).includes(res.status);
    throw new PlatformError(
      `Platform rejected the request (${res.status})${providerMessage ? `: ${providerMessage}` : ""}`,
      { code: res.status === 401 || res.status === 403 ? "auth_error" : res.status === 429 ? "rate_limited" : "provider_error", retryable, providerStatus: res.status }
    );
  }
  return data as T;
}

function extractProviderError(data: any, text: string): string {
  if (data) {
    if (typeof data === "string") return data.slice(0, 300);
    const e = data.error;
    if (typeof e === "string") return (data.error_description || data.message || e).toString().slice(0, 300);
    if (e && typeof e === "object") return String(e.message || e.detail || e.title || JSON.stringify(e)).slice(0, 300);
    if (data.errors?.[0]?.detail) return String(data.errors[0].detail).slice(0, 300);
    if (data.detail) return String(data.detail).slice(0, 300);
    if (data.message) return String(data.message).slice(0, 300);
    if (data.description) return String(data.description).slice(0, 300);
  }
  return (text || "").replace(/<[^>]+>/g, " ").trim().slice(0, 200);
}

export function isConfiguredEnv(names: (string | undefined)[]): boolean {
  return names.every((n) => Boolean(n && process.env[n] && process.env[n]!.trim().length > 0));
}

export function missingEnv(names: (string | undefined)[]): string[] {
  return names.filter((n) => !n || !process.env[n] || process.env[n]!.trim().length === 0) as string[];
}

export function formBody(obj: Record<string, string | undefined>): string {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(obj)) if (v !== undefined && v !== null) params.set(k, v);
  return params.toString();
}

export type OAuthAdapterConfig = {
  platform: PlatformId;
  authUrl: string;
  tokenUrl: string;
  scopes: string[];
  scopeSeparator?: string;
  pkce?: boolean;
  /** Send client_id/client_secret as HTTP Basic auth on the token endpoint. */
  basicAuthToken?: boolean;
  extraAuthParams?: Record<string, string>;
  /** Override token request encoding. Default: application/x-www-form-urlencoded. */
  tokenBody?: "form" | "json";
};

/**
 * Shared OAuth 2.0 authorization-code implementation. Platform adapters extend
 * this and implement fetchAccount / uploadMedia / publishPost.
 */
export abstract class BaseOAuthAdapter implements PublisherAdapter {
  abstract platform: PlatformId;
  abstract displayName: string;
  protected abstract config: OAuthAdapterConfig;
  /** false for providers that issue non-expiring tokens and have no refresh grant (e.g. Facebook Page tokens). */
  protected supportsRefresh = true;

  get clientId(): string {
    const env = PLATFORMS[this.platform].clientIdEnv;
    return env ? process.env[env] ?? "" : "";
  }
  get clientSecret(): string {
    const env = PLATFORMS[this.platform].clientSecretEnv;
    return env ? process.env[env] ?? "" : "";
  }

  missingConfig(): string[] {
    const meta = PLATFORMS[this.platform];
    const required = [meta.clientIdEnv, meta.clientSecretEnv];
    // X supports public clients (PKCE without a secret), so the secret is optional there.
    if (this.config.pkce) return missingEnv([meta.clientIdEnv]);
    return missingEnv(required);
  }
  isConfigured(): boolean {
    return this.missingConfig().length === 0;
  }

  authorizeAccount(ctx: AuthorizeContext): AuthorizeStart {
    if (!this.isConfigured()) {
      return {
        kind: "unavailable",
        reason: `${this.displayName} is not configured on this server yet.`,
        missing: this.missingConfig(),
      };
    }
    const params = new URLSearchParams({
      response_type: "code",
      client_id: this.clientId,
      redirect_uri: ctx.redirectUri,
      state: ctx.state,
      ...(this.config.extraAuthParams ?? {}),
    });
    const scopeValue = this.config.scopes.join(this.config.scopeSeparator ?? " ");
    if (scopeValue) params.set("scope", scopeValue);
    if (this.config.pkce && ctx.codeChallenge) {
      params.set("code_challenge", ctx.codeChallenge);
      params.set("code_challenge_method", "S256");
    }
    return { kind: "redirect", url: `${this.config.authUrl}?${params.toString()}` };
  }

  async exchangeCode(params: { code: string; redirectUri: string; codeVerifier?: string }): Promise<AccountTokens> {
    const body: Record<string, string> = {
      grant_type: "authorization_code",
      code: params.code,
      redirect_uri: params.redirectUri,
    };
    if (params.codeVerifier) body.code_verifier = params.codeVerifier;
    const headers: Record<string, string> = { Accept: "application/json", "User-Agent": USER_AGENT };
    if (this.config.basicAuthToken) {
      headers.Authorization = `Basic ${Buffer.from(`${this.clientId}:${this.clientSecret}`).toString("base64")}`;
    } else {
      body.client_id = this.clientId;
      if (this.clientSecret) body.client_secret = this.clientSecret;
    }
    let data: any;
    if (this.config.tokenBody === "json") {
      headers["Content-Type"] = "application/json";
      const jsonBody: Record<string, string> = { ...body, ...(this.config.basicAuthToken ? {} : {}) };
      data = await httpJson(this.config.tokenUrl, { method: "POST", headers, body: JSON.stringify(jsonBody) });
    } else {
      headers["Content-Type"] = "application/x-www-form-urlencoded";
      data = await httpJson(this.config.tokenUrl, { method: "POST", headers, body: formBody(body) });
    }
    const accessToken = data?.access_token;
    if (!accessToken) {
      throw new PlatformError(`${this.displayName} did not return an access token. ${extractProviderError(data, "")}`.trim(), { code: "token_exchange_failed" });
    }
    return {
      accessToken,
      refreshToken: data.refresh_token ?? null,
      expiresAt: data.expires_in ? new Date(Date.now() + Number(data.expires_in) * 1000).toISOString() : null,
      scopes: typeof data.scope === "string" ? data.scope.split(/[ ,]+/).filter(Boolean) : this.config.scopes,
    };
  }

  async refreshToken(account: ConnectedAccount): Promise<AccountTokens | null> {
    if (!this.supportsRefresh) return null;
    if (!account.refreshToken) return null;
    if (!this.isConfigured()) {
      throw new PlatformError(`${this.displayName} app credentials are not configured.`, { code: "not_configured" });
    }
    const headers: Record<string, string> = { Accept: "application/json", "Content-Type": "application/x-www-form-urlencoded", "User-Agent": USER_AGENT };
    const body: Record<string, string> = {
      grant_type: "refresh_token",
      refresh_token: account.refreshToken,
    };
    if (this.config.basicAuthToken) {
      headers.Authorization = `Basic ${Buffer.from(`${this.clientId}:${this.clientSecret}`).toString("base64")}`;
    } else {
      body.client_id = this.clientId;
      if (this.clientSecret) body.client_secret = this.clientSecret;
    }
    const data = await httpJson(this.config.tokenUrl, { method: "POST", headers, body: formBody(body) });
    if (!data?.access_token) {
      throw new PlatformError(`${this.displayName} did not return a refreshed access token.`, { code: "refresh_failed" });
    }
    return {
      accessToken: data.access_token,
      refreshToken: data.refresh_token ?? account.refreshToken,
      expiresAt: data.expires_in ? new Date(Date.now() + Number(data.expires_in) * 1000).toISOString() : null,
    };
  }

  abstract fetchAccount(account: ConnectedAccount): Promise<AccountProfile>;

  async validateConnection(account: ConnectedAccount): Promise<{ ok: boolean; error?: string; profile?: Partial<AccountProfile> }> {
    try {
      const profile = await this.fetchAccount(account);
      return { ok: true, profile };
    } catch (e: any) {
      return { ok: false, error: e?.message ?? "Connection check failed." };
    }
  }

  validateContent(content: PostContent): ValidationIssue[] {
    return validateContentForPlatform(this.platform, content);
  }

  abstract uploadMedia(account: ConnectedAccount, media: MediaInput[]): Promise<UploadedMedia[]>;
  abstract publishPost(account: ConnectedAccount, content: PostContent): Promise<PublishResult>;

  async checkPublishingStatus(_account: ConnectedAccount, _externalPostId: string): Promise<{ status: "published" | "pending" | "failed"; error?: string }> {
    // Default: the provider returned a post ID synchronously in publishPost, which is its confirmation.
    return { status: "published" };
  }

  async disconnectAccount(_account: ConnectedAccount): Promise<void> {
    // Most networks issue stateless user tokens. Revocation happens by deleting the stored token.
  }

  protected bearer(account: ConnectedAccount): Record<string, string> {
    if (!account.accessToken) throw new PlatformError(`${this.displayName} account has no access token. Reconnect the account.`, { code: "auth_error" });
    return { Authorization: `Bearer ${account.accessToken}` };
  }
}

export function toIsoOrNull(seconds: unknown): string | null {
  const n = Number(seconds);
  if (!Number.isFinite(n) || n <= 0) return null;
  return new Date(Date.now() + n * 1000).toISOString();
}
