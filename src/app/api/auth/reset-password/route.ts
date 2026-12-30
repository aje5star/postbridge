import { NextRequest } from "next/server";
import { route, readJson, ok, requestIp } from "@/lib/http";
import { resetPasswordSchema } from "@/lib/validation";
import { resetPasswordWithToken } from "@/lib/accounts";
import { rateLimit, tooManyRequests } from "@/lib/rate-limit";

export const POST = route(async (req: NextRequest) => {
  const limit = rateLimit(`reset:${requestIp(req)}`, 10, 15 * 60 * 1000);
  if (!limit.ok) return tooManyRequests(limit.retryAfterSeconds);
  const input = await readJson(req, resetPasswordSchema);
  await resetPasswordWithToken(input.token, input.password);
  return ok({ ok: true, message: "Password updated. Log in with your new password.", redirectTo: "/login" });
});
