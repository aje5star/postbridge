import { NextRequest } from "next/server";
import { route, ok, requireApiAuth } from "@/lib/http";
import { listSocialAccounts, publicProviderInfo, tokenState } from "@/lib/social";
import { getWorkspaceUsage } from "@/lib/entitlements";
import { PLATFORMS, isPlatformId } from "@/lib/platforms";

export const GET = route(async (_req: NextRequest) => {
  const auth = await requireApiAuth();
  const accounts = (await listSocialAccounts(auth.workspace.id, true)).map((a) => ({
    ...a,
    platformName: isPlatformId(a.platform) ? PLATFORMS[a.platform].name : a.platform,
    tokenState: tokenState(a),
  }));
  const usage = await getWorkspaceUsage(auth.workspace.id);
  return ok({
    accounts,
    providers: publicProviderInfo(),
    limits: { socialAccounts: usage.socialAccounts, plan: usage.planKey },
  });
});
