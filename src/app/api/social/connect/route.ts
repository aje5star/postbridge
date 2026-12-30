import { NextRequest } from "next/server";
import { cookies } from "next/headers";
import { z } from "zod";
import { route, readJson, ok, HttpError, requireApiAuth, requestIp } from "@/lib/http";
import { isPlatformId, PLATFORM_IDS } from "@/lib/platforms";
import { getAdapter } from "@/lib/publishers/registry";
import { createOAuthState, saveConnectedAccount } from "@/lib/social";
import { createPkcePair } from "@/lib/crypto";
import { rateLimit, tooManyRequests } from "@/lib/rate-limit";
import { logAudit } from "@/lib/audit";

const connectSchema = z.object({
  platform: z.enum(PLATFORM_IDS as [string, ...string[]]),
  options: z.record(z.string().max(200)).optional().default({}),
  credentials: z.record(z.string().max(2000)).optional().default({}),
});

function requestOrigin(req: NextRequest): string {
  const proto = req.headers.get("x-forwarded-proto")?.split(",")[0] ?? req.nextUrl.protocol.replace(":", "");
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  return `${proto}://${host}`;
}

export const POST = route(async (req: NextRequest) => {
  const auth = await requireApiAuth();
  const limit = rateLimit(`connect:${auth.user.id}`, 30, 10 * 60 * 1000);
  if (!limit.ok) return tooManyRequests(limit.retryAfterSeconds);

  const input = await readJson(req, connectSchema);
  if (!isPlatformId(input.platform)) throw new HttpError("Unknown platform.", 400, "unknown_platform");
  const platform = input.platform;
  const adapter = getAdapter(platform);

  if (!adapter.isConfigured()) {
    throw new HttpError(`${adapter.displayName} is not configured on this server yet.`, 409, "setup_required", { missing: adapter.missingConfig() });
  }

  if (platform === "telegram" || platform === "medium" || platform === "bluesky") {
    if (!adapter.connectWithCredentials) throw new HttpError("This platform does not support credential connection.", 400);
    try {
      const { tokens, profile } = await adapter.connectWithCredentials(input.credentials ?? {});
      const accountId = await saveConnectedAccount({ workspaceId: auth.workspace.id, userId: auth.user.id, platform, tokens, profile });
      void requestIp(req);
      const label = profile.handle || profile.name;
      return ok({ ok: true, kind: "connected", accountId, message: `${adapter.displayName} connected as ${label}.` }, 201);
    } catch (e: any) {
      await logAudit({ workspaceId: auth.workspace.id, userId: auth.user.id, action: "social.connect_failed", entityType: "social_account", metadata: { platform, error: String(e?.message ?? "").slice(0, 200) } });
      throw e;
    }
  }

  // OAuth 2.0 authorization code flow
  const redirectUri = `${requestOrigin(req)}/api/social/callback/${platform}`;
  let codeVerifier: string | undefined;
  let codeChallenge: string | undefined;
  if (platform === "x") {
    const pair = createPkcePair();
    codeVerifier = pair.verifier;
    codeChallenge = pair.challenge;
  }
  const state = await createOAuthState({ userId: auth.user.id, workspaceId: auth.workspace.id, platform, redirectUri, codeVerifier, options: input.options });
  const start = adapter.authorizeAccount({ redirectUri, state, codeChallenge });
  if (start.kind !== "redirect") {
    throw new HttpError(start.reason, 409, "setup_required", { missing: start.missing });
  }
  const store = await cookies();
  store.set("pb_oauth_state", state, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/api/social",
    maxAge: 600,
  });
  return ok({ ok: true, kind: "redirect", url: start.url, redirectUri });
});
