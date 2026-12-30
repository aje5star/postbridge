import { NextRequest } from "next/server";
import { route, readJson, ok, requestIp } from "@/lib/http";
import { forgotPasswordSchema } from "@/lib/validation";
import { issuePasswordReset } from "@/lib/accounts";
import { rateLimit, tooManyRequests } from "@/lib/rate-limit";

export const POST = route(async (req: NextRequest) => {
  const ip = requestIp(req);
  const limit = rateLimit(`forgot:${ip}`, 5, 15 * 60 * 1000);
  if (!limit.ok) return tooManyRequests(limit.retryAfterSeconds);
  const { email } = await readJson(req, forgotPasswordSchema);
  const byEmail = rateLimit(`forgot:email:${email}`, 3, 15 * 60 * 1000);
  if (!byEmail.ok) return tooManyRequests(byEmail.retryAfterSeconds);
  const result = await issuePasswordReset(email);
  // Always return the same message so account existence is not revealed.
  const body: Record<string, unknown> = { ok: true, message: "If an account exists for that email, a password reset link has been sent." };
  if (result.sent && !result.delivered) body.resetPath = result.path;
  return ok(body);
});
