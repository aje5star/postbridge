import { NextRequest } from "next/server";
import { route, readJson, ok, requestIp } from "@/lib/http";
import { z } from "zod";
import { emailSchema } from "@/lib/validation";
import { issueEmailVerification } from "@/lib/accounts";
import { get } from "@/lib/db";
import { rateLimit, tooManyRequests } from "@/lib/rate-limit";

export const POST = route(async (req: NextRequest) => {
  const ip = requestIp(req);
  const limit = rateLimit(`resend:${ip}`, 5, 15 * 60 * 1000);
  if (!limit.ok) return tooManyRequests(limit.retryAfterSeconds);
  const { email } = await readJson(req, z.object({ email: emailSchema }));
  const user = await get<{ id: string; email_verified_at: string | null }>(`SELECT id, email_verified_at FROM users WHERE email = ?`, [email]);
  const generic = { ok: true, message: "If the account exists and is not verified, a new verification link has been sent." } as Record<string, unknown>;
  if (!user || user.email_verified_at) return ok(generic);
  const byEmail = rateLimit(`resend:email:${email}`, 3, 15 * 60 * 1000);
  if (!byEmail.ok) return tooManyRequests(byEmail.retryAfterSeconds);
  const v = await issueEmailVerification(user.id, email);
  if (!v.delivered) generic.verificationPath = v.path;
  return ok(generic);
});
