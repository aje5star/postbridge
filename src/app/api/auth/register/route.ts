import { NextRequest } from "next/server";
import { route, readJson, ok, fail, HttpError, requestIp } from "@/lib/http";
import { registerSchema } from "@/lib/validation";
import { createUserAccount, issueEmailVerification } from "@/lib/accounts";
import { rateLimit, tooManyRequests } from "@/lib/rate-limit";
import { logAudit } from "@/lib/audit";
import { run, nowIso } from "@/lib/db";

export const POST = route(async (req: NextRequest) => {
  const ip = requestIp(req);
  const limit = rateLimit(`register:${ip}`, 10, 60 * 60 * 1000);
  if (!limit.ok) return tooManyRequests(limit.retryAfterSeconds);

  const input = await readJson(req, registerSchema);
  if (input.website) throw new HttpError("Registration rejected.", 400, "spam");

  const { userId, workspace, earlyAccess } = await createUserAccount({
    fullName: input.fullName,
    email: input.email,
    password: input.password,
    workspaceName: input.workspaceName,
  });
  const verification = await issueEmailVerification(userId, input.email);
  await logAudit({ workspaceId: workspace.id, userId, action: "auth.registered", entityType: "user", entityId: userId, ip });
  await run(`INSERT INTO notifications (id, user_id, workspace_id, type, title, body, link) VALUES (?, ?, ?, 'account', 'Registration complete', 'Verify your email to activate your account.', '/login')`, [
    `ntf_${userId}_reg`,
    userId,
    workspace.id,
  ]);
  await run(`UPDATE users SET updated_at = ? WHERE id = ?`, [nowIso(), userId]);

  const promoNote = earlyAccess.granted && earlyAccess.endsAt
    ? ` Early access: Pro is free for 2 months, until ${new Date(earlyAccess.endsAt).toLocaleDateString("en-US", { timeZone: "UTC", year: "numeric", month: "long", day: "numeric" })}.`
    : "";
  return ok({
    ok: true,
    message: (verification.delivered
      ? "Account created. Check your email for the verification link."
      : "Account created. Email delivery is not configured on this server, so your verification link is shown below.") + promoNote,
    email: input.email,
    emailDelivery: verification.delivered ? "smtp" : "not_configured",
    verificationPath: verification.delivered ? null : verification.path,
    workspaceName: workspace.name,
    earlyAccess: { granted: earlyAccess.granted, endsAt: earlyAccess.endsAt },
  }, 201);
});

export async function GET() {
  return fail("Method not allowed.", 405);
}
