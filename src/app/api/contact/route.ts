import { NextRequest } from "next/server";
import { route, readJson, ok, requestIp } from "@/lib/http";
import { contactSchema } from "@/lib/validation";
import { run } from "@/lib/db";
import { newId } from "@/lib/crypto";
import { rateLimit, tooManyRequests } from "@/lib/rate-limit";
import { logAudit } from "@/lib/audit";

/** Public contact form. Messages are stored for the admin team. */
export const POST = route(async (req: NextRequest) => {
  const ip = requestIp(req);
  const limit = rateLimit(`contact:${ip}`, 5, 60 * 60 * 1000);
  if (!limit.ok) return tooManyRequests(limit.retryAfterSeconds);
  const input = await readJson(req, contactSchema);
  if (input.website) return ok({ ok: true, message: "Thanks! We will get back to you soon." });
  const id = newId("msg");
  await run(`INSERT INTO contact_messages (id, name, email, subject, message) VALUES (?, ?, ?, ?, ?)`, [id, input.name, input.email, input.subject, input.message]);
  await logAudit({ action: "contact.message_received", entityType: "contact_message", entityId: id, ip });
  return ok({ ok: true, message: "Thanks! Your message was received. We usually reply within one business day." }, 201);
});
