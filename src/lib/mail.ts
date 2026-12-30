import fs from "node:fs";
import path from "node:path";
import { filesBucket, dataDir } from "./db";

export function isEmailConfigured(): boolean {
  return Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);
}

export type MailResult = { delivered: boolean; transport: "smtp" | "outbox-log" };

/**
 * Sends an email through SMTP when configured. When SMTP is not configured the
 * message is appended to data/outbox.log on a local Node install. On Workers there is no
 * local disk, so the message is only logged to the server console.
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
  if (!filesBucket()) {
    try {
      fs.mkdirSync(dataDir(), { recursive: true });
      fs.appendFileSync(path.join(dataDir(), "outbox.log"), line + "\n");
    } catch (e) {
      console.warn("[mail] outbox log could not be written", e);
    }
  } else {
    console.info(`[mail] SMTP is not configured; email to ${input.to} was not sent (${input.subject})`);
  }
  return { delivered: false, transport: "outbox-log" };
}
