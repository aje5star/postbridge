import { NextRequest } from "next/server";
import { z } from "zod";
import { route, readJson, ok, requestIp } from "@/lib/http";
import { verifyEmailToken } from "@/lib/accounts";
import { rateLimit, tooManyRequests } from "@/lib/rate-limit";
import { logAudit } from "@/lib/audit";

export const POST = route(async (req: NextRequest) => {
  const limit = rateLimit(`verify:${requestIp(req)}`, 20, 15 * 60 * 1000);
  if (!limit.ok) return tooManyRequests(limit.retryAfterSeconds);
  const { token } = await readJson(req, z.object({ token: z.string().min(10).max(200) }));
  const result = await verifyEmailToken(token);
  await logAudit({ userId: result.userId, action: "auth.email_verified", entityType: "user", entityId: result.userId, ip: requestIp(req) });
  return ok({ ok: true, message: "Email verified. You can log in now." });
});
