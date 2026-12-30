import Link from "next/link";
import {
  ArrowRight,
  Sparkles,
  Link2,
  PenLine,
  SlidersHorizontal,
  CalendarClock,
  ShieldCheck,
  BarChart3,
  Image as ImageIcon,
  Layers,
  Check,
  Megaphone,
  Zap,
  RefreshCw,
  Lock,
} from "lucide-react";
import { ProductMock } from "@/components/marketing/ProductMock";
import { PlatformBadge } from "@/components/PlatformIcon";
import { PLATFORM_LIST } from "@/lib/platforms";
import { getAllPlans } from "@/lib/entitlements";
import { all } from "@/lib/db";

export const dynamic = "force-dynamic";

const STEPS = [
  { icon: Link2, title: "Connect accounts", text: "Link each network through its official authorization flow. Tokens are encrypted at rest." },
  { icon: PenLine, title: "Compose once", text: "Write a master caption, attach images or video, and add a link and hashtags." },
  { icon: SlidersHorizontal, title: "Tailor per platform", text: "PostBridge creates an independent version for every destination with its own limits." },
  { icon: CalendarClock, title: "Publish or schedule", text: "Send now or queue for later. A server-side worker publishes and records each result." },
];

const FEATURES = [
  { icon: Layers, title: "Multi-destination composer", text: "Select any mix of connected accounts. Each destination keeps its own caption, status and history.", tone: "blue" },
  { icon: SlidersHorizontal, title: "Platform-aware validation", text: "Character limits, required media, accepted formats and file sizes are checked before anything is sent.", tone: "violet" },
  { icon: CalendarClock, title: "Reliable scheduling queue", text: "Jobs run on a server-side worker with retries, backoff, idempotency keys and a full attempt log.", tone: "cyan" },
  { icon: ImageIcon, title: "Secure media library", text: "Upload JPG, PNG, WEBP, GIF, MP4 and MOV. Files are validated by content, stored privately and scoped to your workspace.", tone: "blue" },
  { icon: BarChart3, title: "Analytics that tell the truth", text: "Published and failed counts per platform, daily volume and a success rate computed from real confirmations.", tone: "violet" },
  { icon: Sparkles, title: "AI-assisted drafting", text: "On Pro, draft captions in your tone with hashtags, then refine them in the composer. Requires your own AI key.", tone: "cyan" },
  { icon: ShieldCheck, title: "Private workspaces", text: "Every account owns a private workspace. Every query is scoped, and every sensitive action is audit-logged.", tone: "blue" },
  { icon: RefreshCw, title: "Token health monitoring", text: "See expiry at a glance, refresh tokens where the platform supports it, and reconnect in one click when needed.", tone: "violet" },
];

const TONE_TO_BADGE: Record<string, string> = { blue: "badge-blue", violet: "badge-violet", cyan: "badge-blue" };

export default async function HomePage() {
  const plans = await getAllPlans();
  const announcement = (
    await all<{ id: string; title: string; body: string; level: string }>(
      `SELECT id, title, body, level FROM announcements WHERE is_published = 1 ORDER BY created_at DESC LIMIT 1`
    )
  )[0];

  return (
    <div>
      {/* announcement */}
      {announcement && (
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 pt-4">
          <div className={`badge !rounded-xl !px-4 !py-2.5 !text-[0.82rem] !font-medium w-full !whitespace-normal !justify-start gap-2.5 ${announcement.level === "warning" ? "badge-amber" : announcement.level === "success" ? "badge-green" : "badge-blue"}`}>
            <Megaphone size={15} className="shrink-0" />
            <span><strong>{announcement.title}</strong> — {announcement.body}</span>
          </div>
        </div>
      )}

      {/* HERO */}
      <section className="relative overflow-hidden">
        <div className="absolute inset-0 bg-canvas -z-10" />
        <div className="absolute inset-0 grid-lines -z-10 opacity-60" />
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 pt-14 pb-20 lg:pt-24 lg:pb-28 grid lg:grid-cols-[1.02fr_1fr] gap-14 items-center">
          <div className="animate-fade-up">
            <span className="badge badge-violet !px-3 !py-1.5 !text-xs">
              <Zap size={12} /> 12 networks · One private workspace · Free to start
            </span>
            <h1 className="mt-5 font-[family-name:var(--font-display)] text-4xl sm:text-5xl lg:text-[3.6rem] font-bold tracking-tight leading-[1.06]">
              One Post. <span className="text-gradient">Every Platform.</span> One Dashboard.
            </h1>
            <p className="mt-5 text-base sm:text-lg leading-relaxed max-w-xl" style={{ color: "var(--muted)" }}>
              Manage your social media presence without the repetitive work. Connect your accounts, create content once and distribute it across your favorite platforms.
            </p>
            <div className="mt-8 flex flex-col sm:flex-row gap-3">
              <Link href="/register" className="btn btn-primary btn-lg">
                Get Started Free
                <ArrowRight size={17} />
              </Link>
              <Link href="/features" className="btn btn-secondary btn-lg">
                Explore Features
              </Link>
            </div>
            <ul className="mt-7 flex flex-wrap gap-x-5 gap-y-2 text-sm" style={{ color: "var(--muted)" }}>
              {["Free plan with 20 publishing actions / month", "No credit card required", "Disconnect or delete your data anytime"].map((t) => (
                <li key={t} className="inline-flex items-center gap-1.5">
                  <Check size={15} style={{ color: "var(--success)" }} /> {t}
                </li>
              ))}
            </ul>
          </div>
          <div className="animate-fade-up delay-2">
            <ProductMock />
          </div>
        </div>
      </section>

      {/* WORKFLOW */}
      <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-16 lg:py-24">
        <div className="max-w-2xl mb-10">
          <span className="badge badge-blue">The publishing workflow</span>
          <h2 className="mt-4 font-[family-name:var(--font-display)] text-3xl sm:text-4xl font-bold tracking-tight">From one idea to every feed in four steps</h2>
          <p className="mt-3" style={{ color: "var(--muted)" }}>
            PostBridge keeps the writing simple and the publishing honest. Each destination moves through its own states — Draft, Pending, Scheduled, Processing, Published, Failed or Cancelled — and only shows Published after the network confirms.
          </p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {STEPS.map((s, i) => (
            <div key={s.title} className="card card-hover p-5 relative overflow-hidden animate-fade-up" style={{ animationDelay: `${i * 0.07}s` }}>
              <span className="absolute right-4 top-3 font-[family-name:var(--font-display)] text-4xl font-bold opacity-10">0{i + 1}</span>
              <div className="w-10 h-10 rounded-xl brand-gradient text-white flex items-center justify-center mb-4">
                <s.icon size={19} />
              </div>
              <h3 className="font-semibold">{s.title}</h3>
              <p className="mt-1.5 text-sm leading-relaxed" style={{ color: "var(--muted)" }}>{s.text}</p>
            </div>
          ))}
        </div>
        <div className="mt-6 flex justify-center">
          <Link href="/how-it-works" className="btn btn-secondary">
            See how it works in detail <ArrowRight size={15} />
          </Link>
        </div>
      </section>

      {/* PLATFORMS */}
      <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-10 lg:py-16">
        <div className="card p-6 sm:p-10 relative overflow-hidden">
          <div className="absolute -right-24 -top-24 w-80 h-80 rounded-full blur-3xl opacity-25" style={{ background: "var(--primary-2)" }} />
          <div className="grid lg:grid-cols-[1fr_1.4fr] gap-10 items-center relative">
            <div>
              <span className="badge badge-violet">Supported integrations</span>
              <h2 className="mt-4 font-[family-name:var(--font-display)] text-3xl font-bold tracking-tight">Twelve networks. One provider-based engine.</h2>
              <p className="mt-3 text-sm leading-relaxed" style={{ color: "var(--muted)" }}>
                Every platform has its own adapter with authorization, validation, media upload, publishing and status checks. Connect only the networks whose developer credentials are configured on your server — PostBridge never fakes a connection.
              </p>
              <Link href="/platforms" className="btn btn-secondary mt-5">
                Compare platform support <ArrowRight size={15} />
              </Link>
            </div>
            <div className="grid grid-cols-3 sm:grid-cols-4 gap-3">
              {PLATFORM_LIST.map((p) => (
                <div key={p.id} className="rounded-xl border p-3 flex flex-col items-center gap-2 text-center card-hover" style={{ borderColor: "var(--border)", background: "var(--surface)" }}>
                  <PlatformBadge platform={p.id} size={40} iconSize={18} />
                  <span className="text-xs font-medium">{p.name}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* FEATURES */}
      <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-16 lg:py-24">
        <div className="max-w-2xl mb-10">
          <span className="badge badge-blue">Built for real work</span>
          <h2 className="mt-4 font-[family-name:var(--font-display)] text-3xl sm:text-4xl font-bold tracking-tight">Everything you need to run a consistent presence</h2>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {FEATURES.map((f, i) => (
            <div key={f.title} className="card card-hover p-5 animate-fade-up" style={{ animationDelay: `${i * 0.04}s` }}>
              <div className={`w-9 h-9 rounded-lg inline-flex items-center justify-center border ${TONE_TO_BADGE[f.tone]}`}>
                <f.icon size={17} />
              </div>
              <h3 className="mt-3.5 font-semibold text-[0.95rem]">{f.title}</h3>
              <p className="mt-1.5 text-sm leading-relaxed" style={{ color: "var(--muted)" }}>{f.text}</p>
            </div>
          ))}
        </div>
      </section>

      {/* TRUST */}
      <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 pb-8">
        <div className="card p-6 sm:p-8 grid sm:grid-cols-3 gap-6">
          {[
            { icon: Lock, title: "Encrypted tokens", text: "OAuth tokens are sealed with AES-256-GCM before they touch the database and are never sent to the browser." },
            { icon: ShieldCheck, title: "Tenant isolation", text: "Workspace scoping is applied to every read and write. Access to another workspace returns “not found”." },
            { icon: BarChart3, title: "Audit logs", text: "Sign-ins, publishing actions, account changes and admin operations are recorded with timestamps." },
          ].map((t) => (
            <div key={t.title} className="flex gap-3.5">
              <div className="w-10 h-10 rounded-xl shrink-0 flex items-center justify-center border" style={{ background: "var(--surface-2)", color: "var(--primary)" }}>
                <t.icon size={18} />
              </div>
              <div>
                <h3 className="font-semibold text-sm">{t.title}</h3>
                <p className="mt-1 text-sm leading-relaxed" style={{ color: "var(--muted)" }}>{t.text}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* PRICING TEASER */}
      <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-16 lg:py-24">
        <div className="text-center max-w-2xl mx-auto mb-10">
          <span className="badge badge-violet">Freemium, no surprises</span>
          <h2 className="mt-4 font-[family-name:var(--font-display)] text-3xl sm:text-4xl font-bold tracking-tight">Start free. Upgrade when you need more reach.</h2>
        </div>
        <div className="grid gap-5 md:grid-cols-2 max-w-4xl mx-auto">
          {(["free", "pro"] as const).map((key) => {
            const plan = plans[key];
            const pro = key === "pro";
            return (
              <div key={key} className={`card p-6 sm:p-7 relative ${pro ? "!border-[color:color-mix(in_srgb,var(--primary)_55%,transparent)]" : ""}`}>
                {pro && <span className="absolute -top-3 left-6 badge badge-violet !bg-[color:var(--surface-solid)]">Most popular</span>}
                <div className="flex items-baseline justify-between">
                  <h3 className="font-[family-name:var(--font-display)] text-xl font-semibold">{plan.name}</h3>
                  <div className="text-right">
                    <span className="font-[family-name:var(--font-display)] text-3xl font-bold">${plan.priceMonthly}</span>
                    <span className="text-sm" style={{ color: "var(--muted)" }}> / month</span>
                  </div>
                </div>
                <p className="mt-1.5 text-sm" style={{ color: "var(--muted)" }}>{plan.tagline}</p>
                <ul className="mt-5 space-y-2.5 text-sm">
                  {plan.features.map((f) => (
                    <li key={f} className="flex gap-2.5">
                      <Check size={16} className="shrink-0 mt-0.5" style={{ color: pro ? "var(--primary-2)" : "var(--success)" }} />
                      <span>{f}</span>
                    </li>
                  ))}
                </ul>
                <Link href={pro ? "/register?plan=pro" : "/register"} className={`btn mt-6 w-full ${pro ? "btn-primary" : "btn-secondary"}`}>
                  {pro ? "Start with Pro" : "Get Started Free"}
                </Link>
              </div>
            );
          })}
        </div>
        <p className="text-center text-sm mt-6" style={{ color: "var(--muted)" }}>
          See the full breakdown on the <Link href="/pricing" className="underline" style={{ color: "var(--primary)" }}>pricing page</Link>.
        </p>
      </section>

      {/* CTA */}
      <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 pb-8">
        <div className="relative overflow-hidden rounded-3xl p-8 sm:p-12 text-center brand-gradient text-white" style={{ boxShadow: "var(--shadow-glow)" }}>
          <div className="absolute inset-0 opacity-25" style={{ backgroundImage: "radial-gradient(circle at 20% 20%, #fff 1px, transparent 1px)", backgroundSize: "26px 26px" }} />
          <div className="relative">
            <h2 className="font-[family-name:var(--font-display)] text-3xl sm:text-4xl font-bold tracking-tight">Your next post can be everywhere in minutes.</h2>
            <p className="mt-3 max-w-xl mx-auto text-white/85">Create your private workspace, connect an account and publish your first post today.</p>
            <div className="mt-7 flex flex-col sm:flex-row gap-3 justify-center">
              <Link href="/register" className="btn btn-lg !bg-white !text-[#1b2559] hover:!bg-white/90">
                Get Started Free <ArrowRight size={17} />
              </Link>
              <Link href="/pricing" className="btn btn-lg !bg-white/10 !text-white !border-white/30">
                View pricing
              </Link>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
