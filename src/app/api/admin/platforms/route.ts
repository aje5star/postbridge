import { NextRequest } from "next/server";
import { route, ok, requireApiAdmin } from "@/lib/http";
import { getIntegrationStatuses } from "@/lib/publishers/registry";
import { all } from "@/lib/db";
import { PLATFORMS, isPlatformId } from "@/lib/platforms";

export const GET = route(async (_req: NextRequest) => {
  await requireApiAdmin();
  const statuses = getIntegrationStatuses();
  const counts = await all<any>(
    `SELECT platform, status, COUNT(*) AS c FROM social_accounts WHERE status <> 'disconnected' GROUP BY platform, status`
  );
  const byPlatform = new Map<string, { connected: number; needs_reauth: number; error: number }>();
  for (const c of counts) {
    const cur = byPlatform.get(c.platform) ?? { connected: 0, needs_reauth: 0, error: 0 };
    if (c.status === "connected") cur.connected += Number(c.c);
    else if (c.status === "needs_reauth") cur.needs_reauth += Number(c.c);
    else if (c.status === "error") cur.error += Number(c.c);
    byPlatform.set(c.platform, cur);
  }
  return ok({
    integrations: statuses.map((s) => ({
      ...s,
      description: PLATFORMS[s.platform].description,
      accounts: byPlatform.get(s.platform) ?? { connected: 0, needs_reauth: 0, error: 0 },
    })),
  });
});

void isPlatformId;
