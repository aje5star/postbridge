import { NextRequest } from "next/server";
import { route, readJson, ok, requestIp } from "@/lib/http";
import { loginSchema } from "@/lib/validation";
import { authenticate } from "@/lib/accounts";
import { createSession, getClientIp, requestMeta } from "@/lib/auth";
import { rateLimit, tooManyRequests } from "@/lib/rate-limit";
import { logAudit } from "@/lib/audit";
import { run, nowIso } from "@/lib/db";

export const POST = route(async (req: NextRequest) => {
  const ip = requestIp(req);
  const byIp = rateLimit(`login:ip:${ip}`, 30, 15 * 60 * 1000);
  if (!byIp.ok) return tooManyRequests(byIp.retryAfterSeconds);

  const input = await readJson(req, loginSchema);
  const byEmail = rateLimit(`login:email:${input.email}`, 10, 15 * 60 * 1000);
  if (!byEmail.ok) return tooManyRequests(byEmail.retryAfterSeconds);

  const result = await authenticate(input.email, input.password);
  if (!result.ok) {
    await logAudit({ action: "auth.login_failed", entityType: "user", metadata: { email: input.email, reason: result.reason }, ip });
    if (result.reason === "unverified") {
      return ok({ error: "Verify your email address before logging in. You can request a new verification link.", code: "email_not_verified" }, 403);
    }
    return ok({ error: "Incorrect email or password.", code: "invalid_credentials" }, 401);
  }

  const meta = await requestMeta();
  await createSession(result.userId, { userAgent: meta.userAgent, ip });
  await run(`UPDATE users SET last_login_at = ?, updated_at = ? WHERE id = ?`, [nowIso(), nowIso(), result.userId]);
  await logAudit({ userId: result.userId, action: "auth.logged_in", entityType: "user", entityId: result.userId, ip });

  return ok({ ok: true, redirectTo: "/dashboard" });
});

export async function GET() {
  return ok({ error: "Method not allowed." }, 405);
}
