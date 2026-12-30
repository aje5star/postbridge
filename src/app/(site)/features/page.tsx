import Link from "next/link";
import {
  ArrowRight, Layers, SlidersHorizontal, CalendarClock, Image as ImageIcon, BarChart3, Sparkles, ShieldCheck, RefreshCw, Bell, Users, Lock, FileCheck2, Send, ListChecks,
} from "lucide-react";

export const metadata = { title: "Features" };

const GROUPS = [
  {
    badge: "Composer",
    title: "Write once. Make it right for every network.",
    icon: Layers,
    items: [
      { icon: Layers, title: "Master caption + per-destination versions", text: "Start with one caption. PostBridge creates an independent content version for every selected destination, and you can edit each one before anything is published." },
      { icon: FileCheck2, title: "Live platform validation", text: "Character limits, required titles, required media, accepted image and video formats and size limits are validated on the client and again on the server." },
      { icon: ImageIcon, title: "Images and video", text: "Upload JPG, PNG, WEBP, GIF, MP4 or MOV. File content is checked against its type before it is stored privately in your workspace." },
      { icon: ListChecks, title: "Links and hashtags", text: "Attach a link, add hashtag helpers, and let each adapter place links the way its platform expects." },
    ],
  },
  {
    badge: "Publishing",
    title: "A queue you can trust.",
    icon: Send,
    items: [
      { icon: CalendarClock, title: "Destination-based queue", text: "Every destination is a separate job with its own status: Draft, Pending, Scheduled, Processing, Published, Failed or Cancelled." },
      { icon: RefreshCw, title: "Retries with backoff", text: "Transient errors (rate limits, network blips, 5xx responses) are retried up to three times. Invalid content and auth errors fail fast." },
      { icon: FileCheck2, title: "Honest confirmation", text: "A destination becomes Published only after the platform returns a post ID (and confirms it when a status endpoint exists)." },
      { icon: Lock, title: "Idempotency + duplicate prevention", text: "Each destination carries an idempotency key and an atomic job claim. A published destination is never sent twice." },
    ],
  },
  {
    badge: "Operations",
    title: "Know what is happening, and why.",
    icon: BarChart3,
    items: [
      { icon: BarChart3, title: "Analytics from real results", text: "Published and failed counts per platform, daily volume, success rate and recent publishing attempts with duration and error messages." },
      { icon: Bell, title: "Notifications", text: "Get notified when a destination publishes or fails, with a direct link to the post or the failure list." },
      { icon: Users, title: "Private workspaces", text: "Every user gets a private workspace. Pro unlocks more workspaces and higher limits. Every record is scoped by workspace." },
      { icon: ShieldCheck, title: "Audit trail and admin console", text: "Sensitive actions are audit-logged. Administrators can manage users, plan limits, integrations, errors and announcements." },
    ],
  },
];

export default function FeaturesPage() {
  return (
    <div>
      <section className="relative overflow-hidden">
        <div className="absolute inset-0 bg-canvas -z-10" />
        <div className="absolute inset-0 grid-lines -z-10 opacity-50" />
        <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8 pt-16 pb-12 text-center">
          <span className="badge badge-violet">Features</span>
          <h1 className="mt-5 font-[family-name:var(--font-display)] text-4xl sm:text-5xl font-bold tracking-tight">Everything between “I have an idea” and “it is live everywhere”</h1>
          <p className="mt-5 text-lg" style={{ color: "var(--muted)" }}>
            PostBridge is a complete workspace for cross-posting: composer, media library, scheduling queue, analytics, AI drafting and administration.
          </p>
          <div className="mt-8 flex flex-col sm:flex-row gap-3 justify-center">
            <Link href="/register" className="btn btn-primary btn-lg">Get Started Free <ArrowRight size={17} /></Link>
            <Link href="/platforms" className="btn btn-secondary btn-lg">See supported platforms</Link>
          </div>
        </div>
      </section>

      {GROUPS.map((g) => (
        <section key={g.title} className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-12 lg:py-16">
          <div className="max-w-2xl mb-8">
            <span className="badge badge-blue">{g.badge}</span>
            <h2 className="mt-4 font-[family-name:var(--font-display)] text-3xl font-bold tracking-tight">{g.title}</h2>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {g.items.map((it) => (
              <div key={it.title} className="card card-hover p-5">
                <div className="w-10 h-10 rounded-xl flex items-center justify-center border" style={{ background: "color-mix(in srgb, var(--primary) 12%, transparent)", borderColor: "color-mix(in srgb, var(--primary) 30%, transparent)", color: "var(--primary)" }}>
                  <it.icon size={18} />
                </div>
                <h3 className="mt-4 font-semibold">{it.title}</h3>
                <p className="mt-1.5 text-sm leading-relaxed" style={{ color: "var(--muted)" }}>{it.text}</p>
              </div>
            ))}
          </div>
        </section>
      ))}

      <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 pb-16">
        <div className="card p-6 sm:p-10 flex flex-col lg:flex-row gap-8 items-start lg:items-center justify-between relative overflow-hidden">
          <div className="absolute -left-20 -bottom-24 w-72 h-72 rounded-full blur-3xl opacity-20" style={{ background: "var(--primary)" }} />
          <div className="relative max-w-2xl">
            <span className="badge badge-violet"><Sparkles size={11} /> Pro extras</span>
            <h2 className="mt-4 font-[family-name:var(--font-display)] text-2xl sm:text-3xl font-bold tracking-tight">AI-assisted content, advanced scheduling and deeper analytics</h2>
            <p className="mt-3 text-sm leading-relaxed" style={{ color: "var(--muted)" }}>
              Pro raises the limits to 10 connected profiles and 300 publishing actions per month, allows up to 5 workspaces and unlocks the AI assistant (with your own provider key), 30-day analytics history, best-hour hints and priority support.
            </p>
          </div>
          <Link href="/pricing" className="btn btn-primary btn-lg shrink-0 relative">Compare plans <ArrowRight size={16} /></Link>
        </div>
      </section>
    </div>
  );
}
