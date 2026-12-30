import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getAuth } from "@/lib/auth";
import { isPlatformId } from "@/lib/platforms";
import { getAdapter } from "@/lib/publishers/registry";
import { consumeOAuthState, saveConnectedAccount } from "@/lib/social";
import { logAudit } from "@/lib/audit";
import { redactSensitive } from "@/lib/crypto";

function back(req: NextRequest, params: Record<string, string>) {
  const url = new URL("/dashboard/accounts", req.nextUrl.origin);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  const res = NextResponse.redirect(url);
  res.cookies.set("pb_oauth_state", "", { path: "/api/social", maxAge: 0 });
  return res;
}

/** OAuth redirect target. Validates state, exchanges the code, verifies the account, then stores it. */
export async function GET(req: NextRequest, ctx: { params: Promise<{ platform: string }> }) {
  const { platform } = await ctx.params;
  if (!isPlatformId(platform)) return back(req, { error: "Unsupported platform." });

  const auth = await getAuth();
  if (!auth) {
    const login = new URL("/login", req.nextUrl.origin);
    login.searchParams.set("next", "/dashboard/accounts");
    return NextResponse.redirect(login);
  }

  const providerError = req.nextUrl.searchParams.get("error");
  if (providerError) {
    const desc = req.nextUrl.searchParams.get("error_description") ?? "";
    return back(req, { error: `${platform} authorization was cancelled or denied. ${desc}`.trim().slice(0, 200) });
  }

  const code = req.nextUrl.searchParams.get("code");
  const state = req.nextUrl.searchParams.get("state");
  const cookieState = (await cookies()).get("pb_oauth_state")?.value;
  if (!code || !state) return back(req, { error: "Authorization response is missing the code or state." });
  if (!cookieState || cookieState !== state) {
    await logAudit({ workspaceId: auth.workspace.id, userId: auth.user.id, action: "social.oauth_state_mismatch", entityType: "social_account", metadata: { platform } });
    return back(req, { error: "Authorization state check failed. Start the connection again." });
  }
  const st = await consumeOAuthState(state, auth.user.id, platform);
  if (!st || st.workspaceId !== auth.workspace.id) {
    return back(req, { error: "Authorization request expired or was already used. Start the connection again." });
  }

  const adapter = getAdapter(platform);
  if (!adapter.exchangeCode) return back(req, { error: `${platform} does not support this sign-in flow.` });

  try {
    const tokens = await adapter.exchangeCode({ code, redirectUri: st.redirectUri, codeVerifier: st.codeVerifier });
    const profile = await adapter.fetchAccount({
      id: "pending",
      workspaceId: st.workspaceId,
      platform,
      accountName: "",
      accountHandle: null,
      externalId: "",
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken ?? null,
      tokenExpiresAt: tokens.expiresAt ?? null,
      metadata: { ...(st.options ?? {}) },
    });
    await saveConnectedAccount({ workspaceId: st.workspaceId, userId: auth.user.id, platform, tokens, profile });
    return back(req, { connected: platform });
  } catch (e: any) {
    const message = redactSensitive(String(e?.message ?? "Connection failed.")).slice(0, 220);
    await logAudit({ workspaceId: st.workspaceId, userId: auth.user.id, action: "social.connect_failed", entityType: "social_account", metadata: { platform, error: message } });
    return back(req, { error: message });
  }
}
