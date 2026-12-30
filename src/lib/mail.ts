import fs from "node:fs";
import path from "node:path";
import { dataDir } from "./db";

export function isEmailConfigured(): boolean {
  return Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);
}

export type MailResult = { delivered: boolean; transport: "smtp" | "outbox-log" };

/**
 * Sends an email through SMTP when configured. When SMTP is not configured the
 * message is appended to data/outbox.log so development and self-hosted
 * installs can still complete verification and password reset.
 */
export async function sendMail(input: { to: string; subject: string; text: string; html?: string }): Promise<MailResult> {
  const from = process.env.EMAIL_FROM || "PostBridge <no-reply@postbridge.local>";
  if (isEmailConfigured()) {
    const nodemailer = await import("nodemailer");
    const transport = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT || 587),
      secure: Number(process.env.SMTP_PORT || 587) === 465,
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
    });
    await transport.sendMail({ from, to: input.to, subject: input.subject, text: input.text, html: input.html ?? input.text });
    return { delivered: true, transport: "smtp" };
  }
  const line = JSON.stringify({ at: new Date().toISOString(), from, to: input.to, subject: input.subject, text: input.text });
  fs.appendFileSync(path.join(dataDir(), "outbox.log"), line + "\n");
  return { delivered: false, transport: "outbox-log" };
}
