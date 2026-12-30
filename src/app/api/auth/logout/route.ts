import { NextRequest } from "next/server";
import { route, ok, requestIp } from "@/lib/http";
import { destroyCurrentSession, getAuth } from "@/lib/auth";
import { logAudit } from "@/lib/audit";

export const POST = route(async (req: NextRequest) => {
  const auth = await getAuth();
  if (auth) {
    await logAudit({ workspaceId: auth.workspace.id, userId: auth.user.id, action: "auth.logged_out", entityType: "user", entityId: auth.user.id, ip: requestIp(req) });
  }
  await destroyCurrentSession();
  return ok({ ok: true, redirectTo: "/" });
});
