import Link from "next/link";
import { ArrowRight, Link2, PenLine, SlidersHorizontal, CalendarClock, Send, CheckCircle2, XCircle, Clock, Ban, FileText, Loader2, ListChecks } from "lucide-react";

export const metadata = { title: "How It Works" };

const STEPS = [
  {
    icon: Link2,
    title: "1. Connect your social accounts",
    text: "Open Social Accounts and connect each network through its official authorization. PostBridge stores the access token encrypted with AES-256-GCM, shows who authorized it and when, and monitors expiry. If a network's developer credentials are not configured on this server, the card says “Setup required” instead of pretending to connect.",
    points: ["Official OAuth 2.0 where the platform offers it", "Verified credential login for Telegram, Medium and Bluesky", "Validate, refresh or disconnect at any time"],
  },
  {
    icon: PenLine,
    title: "2. Compose once",
    text: "Write a master caption, add a title, attach images or a video from your private media library, add a link and drop in hashtags. The composer shows character counters and platform rules as you type.",
    points: ["Upload JPG, PNG, WEBP, GIF, MP4, MOV", "Drag-free media manager with size and type checks", "Optional AI draft on Pro"],
  },
  {
    icon: SlidersHorizontal,
    title: "3. Pick destinations and tailor each one",
    text: "Select one or more connected accounts. PostBridge creates an independent content version for each destination, so a 280-character X post and a 2,200-character Instagram caption can live in the same campaign. Edit any destination separately.",
    points: ["Per-destination caption editor with live validation", "Clear warnings for missing titles or required media", "A live preview styled per platform"],
  },
  {
    icon: CalendarClock,
    title: "4. Save, schedule or publish now",
    text: "Save as a draft, pick a date and time, or publish immediately. Scheduling stores the exact UTC time you chose and queues one job per destination. The browser is never responsible for firing posts.",
    points: ["Server-side worker polls the queue every few seconds", "Retry with backoff on transient errors", "Cancel a schedule to return it to Drafts"],
  },
  {
    icon: Send,
    title: "5. Watch each destination reach its real status",
    text: "The worker publishes each destination independently and logs every attempt. Success is recorded only when the platform confirms with a post ID. Failures show the platform's own error message and can be retried individually.",
    points: ["Full attempt history with duration and response summary", "Notifications on success and failure", "No secrets or tokens in logs"],
  },
];

const LIFECYCLE = [
  { status: "Draft", icon: FileText, text: "Saved in your workspace. Nothing is queued." },
  { status: "Scheduled", icon: Clock, text: "Waiting for its run time. A job exists in the queue." },
  { status: "Pending", icon: ListChecks, text: "Publish now was requested. The worker will claim it." },
  { status: "Processing", icon: Loader2, text: "A worker holds the job and is talking to the platform." },
  { status: "Published", icon: CheckCircle2, text: "The platform confirmed with an external post ID." },
  { status: "Failed", icon: XCircle, text: "The platform rejected it or retries were exhausted. The error is shown." },
  { status: "Cancelled", icon: Ban, text: "The schedule was cancelled or the account was disconnected." },
];

export default function HowItWorksPage() {
  return (
    <div>
      <section className="relative overflow-hidden">
        <div className="absolute inset-0 bg-canvas -z-10" />
        <div className="absolute inset-0 grid-lines -z-10 opacity-50" />
        <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8 pt-16 pb-12 text-center">
          <span className="badge badge-blue">How It Works</span>
          <h1 className="mt-5 font-[family-name:var(--font-display)] text-4xl sm:text-5xl font-bold tracking-tight">Five steps from draft to published</h1>
          <p className="mt-5 text-lg" style={{ color: "var(--muted)" }}>
            No magic and no fake success states. Here is exactly what happens when you use PostBridge.
          </p>
        </div>
      </section>

      <section className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8 pb-8">
        <div className="space-y-4">
          {STEPS.map((s) => (
            <div key={s.title} className="card p-6 sm:p-8 flex flex-col sm:flex-row gap-5">
              <div className="w-12 h-12 rounded-2xl brand-gradient text-white flex items-center justify-center shrink-0">
                <s.icon size={22} />
              </div>
              <div className="flex-1">
                <h2 className="font-[family-name:var(--font-display)] text-xl font-semibold">{s.title}</h2>
                <p className="mt-2 text-sm leading-relaxed" style={{ color: "var(--muted)" }}>{s.text}</p>
                <ul className="mt-3 grid sm:grid-cols-2 gap-x-6 gap-y-1.5 text-sm">
                  {s.points.map((p) => (
                    <li key={p} className="flex gap-2">
                      <CheckCircle2 size={15} className="mt-0.5 shrink-0" style={{ color: "var(--success)" }} />
                      <span>{p}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8 py-12">
        <div className="text-center mb-8">
          <span className="badge badge-violet">Destination lifecycle</span>
          <h2 className="mt-4 font-[family-name:var(--font-display)] text-3xl font-bold tracking-tight">Every destination has its own state</h2>
          <p className="mt-3 max-w-2xl mx-auto" style={{ color: "var(--muted)" }}>
            A post is only “Published” when every destination has reached a final state — and even then, each destination keeps its own result.
          </p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {LIFECYCLE.map((l) => (
            <div key={l.status} className="card p-4">
              <div className="flex items-center gap-2 font-semibold text-sm">
                <l.icon size={16} style={{ color: "var(--primary)" }} /> {l.status}
              </div>
              <p className="mt-1.5 text-xs leading-relaxed" style={{ color: "var(--muted)" }}>{l.text}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8 pb-16 text-center">
        <div className="card p-8 sm:p-10">
          <h2 className="font-[family-name:var(--font-display)] text-2xl sm:text-3xl font-bold tracking-tight">Ready to try it with your own accounts?</h2>
          <p className="mt-3 max-w-xl mx-auto text-sm" style={{ color: "var(--muted)" }}>
            Create a free account, upload a test post and watch the destination states update in real time.
          </p>
          <div className="mt-6 flex flex-col sm:flex-row gap-3 justify-center">
            <Link href="/register" className="btn btn-primary btn-lg">Get Started Free <ArrowRight size={16} /></Link>
            <Link href="/platforms" className="btn btn-secondary btn-lg">View platforms</Link>
          </div>
        </div>
      </section>
    </div>
  );
}
