import { NextRequest } from "next/server";
import { route, ok, requireApiAuth, requestIp } from "@/lib/http";
import { disconnectSocialAccount } from "@/lib/social";

/** Disconnect a social account and revoke its stored tokens. */
export const DELETE = route(async (req: NextRequest, ctx) => {
  const auth = await requireApiAuth();
  const { id } = await ctx.params;
  await disconnectSocialAccount({ workspaceId: auth.workspace.id, userId: auth.user.id, accountId: id, ip: requestIp(req) });
  return ok({ ok: true, message: "Account disconnected. Its tokens were deleted." });
});
