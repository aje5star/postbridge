"use client";

import Link from "next/link";
import { LifeBuoy, BookOpen, MessageSquareText, ShieldCheck, KeyRound, CalendarClock, Image as ImageIcon } from "lucide-react";
import { ContactForm } from "@/components/marketing/ContactForm";

const FAQ = [
  {
    icon: KeyRound,
    q: "A platform card says “Setup required”. What does that mean?",
    a: "It means the server does not have that network's developer app credentials yet. The card lists the exact environment variables to add (for example META_APP_ID and META_APP_SECRET for Facebook and Instagram). After the operator adds them and restarts the server, the card becomes “Ready” and you can authorize. PostBridge never shows a platform as connected without a real authorization.",
  },
  {
    icon: ShieldCheck,
    q: "Why does my destination show “Failed”?",
    a: "The platform rejected the post, or the retries were used up. Open Scheduled → Failed jobs to read the exact message from the platform (for example an expired token or a missing required media). Fix the cause, then press Retry on that destination. A destination only becomes “Published” when the platform returns a post ID.",
  },
  {
    icon: CalendarClock,
    q: "Will a scheduled post publish if I close my browser?",
    a: "Yes. Scheduling writes a job to the server-side queue with the exact UTC time. A worker process on the server (npm run worker, or the /api/cron/process endpoint called by a scheduler) publishes it. Browser timers are never used.",
  },
  {
    icon: ImageIcon,
    q: "Which files can I upload?",
    a: "JPG, PNG, WEBP, GIF, MP4 and MOV. The server checks the real file content, not only the extension. Each plan has a maximum file size (Free 25 MB, Pro 200 MB by default). Some platforms accept only certain formats — the composer tells you before you publish.",
  },
  {
    icon: BookOpen,
    q: "What counts as a publishing action?",
    a: "One destination that PostBridge sends to a platform. A post sent to three networks uses three actions. Failed attempts are not counted. The Overview page shows your usage against the plan limit, and the limit resets on the first day of each month (UTC).",
  },
];

export function HelpClient() {
  return (
    <div className="space-y-6 max-w-5xl">
      <div>
        <h1 className="font-[family-name:var(--font-display)] text-2xl sm:text-3xl font-bold tracking-tight">Help &amp; Support</h1>
        <p className="mt-1 text-sm" style={{ color: "var(--muted)" }}>Answers to common questions, plus a direct line to the team.</p>
      </div>

      <div className="grid sm:grid-cols-3 gap-3">
        {[
          { href: "/platforms", label: "Platform guides", text: "Limits, formats and API docs for all 12 networks.", icon: BookOpen },
          { href: "/how-it-works", label: "How publishing works", text: "The queue, retries and destination states explained.", icon: CalendarClock },
          { href: "/dashboard/accounts", label: "Connection status", text: "See which integrations are ready on this server.", icon: KeyRound },
        ].map((c) => (
          <Link key={c.href} href={c.href} className="card card-hover p-4">
            <c.icon size={18} style={{ color: "var(--primary)" }} />
            <p className="mt-2 font-semibold text-sm">{c.label}</p>
            <p className="mt-1 text-xs leading-relaxed" style={{ color: "var(--muted)" }}>{c.text}</p>
          </Link>
        ))}
      </div>

      <section className="card p-5 sm:p-6">
        <h2 className="font-[family-name:var(--font-display)] text-lg font-semibold inline-flex items-center gap-2 mb-4"><LifeBuoy size={17} style={{ color: "var(--primary)" }} /> Frequently asked questions</h2>
        <div className="space-y-2.5">
          {FAQ.map((f) => (
            <details key={f.q} className="rounded-xl border p-4 group" style={{ borderColor: "var(--border)" }}>
              <summary className="cursor-pointer text-sm font-semibold list-none flex items-start gap-2.5">
                <f.icon size={16} className="shrink-0 mt-0.5" style={{ color: "var(--primary)" }} />
                <span className="flex-1">{f.q}</span>
                <span className="text-lg leading-none transition-transform group-open:rotate-45" style={{ color: "var(--primary)" }}>+</span>
              </summary>
              <p className="mt-3 text-sm leading-relaxed pl-[26px]" style={{ color: "var(--muted)" }}>{f.a}</p>
            </details>
          ))}
        </div>
      </section>

      <section className="card p-5 sm:p-6">
        <h2 className="font-[family-name:var(--font-display)] text-lg font-semibold inline-flex items-center gap-2 mb-1.5"><MessageSquareText size={17} style={{ color: "var(--primary)" }} /> Contact support</h2>
        <p className="text-sm mb-5" style={{ color: "var(--muted)" }}>Describe the issue and, if it is about a failed post, include the platform and the error text from the queue. Pro users get priority support.</p>
        <ContactForm />
      </section>
    </div>
  );
}
