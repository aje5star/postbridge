import Link from "next/link";
import { PricingTable } from "@/components/marketing/PricingTable";
import { getAllPlans } from "@/lib/entitlements";
import { earlyAccessStatus } from "@/lib/early-access";

export const dynamic = "force-dynamic";
export const metadata = { title: "Pricing" };

const FAQ = [
  { q: "What counts as a publishing action?", a: "Each destination that PostBridge sends to a platform counts once. Publishing one post to three networks uses three publishing actions. Failed attempts are not counted against your monthly total." },
  { q: "What happens when I reach my monthly limit?", a: "New schedules and immediate publishes are blocked with a clear message until the next month starts or you upgrade. Drafts and editing keep working." },
  { q: "Can I cancel Pro at any time?", a: "Yes. Pro is a monthly or yearly subscription managed through Stripe. When it ends, the workspace returns to the Free limits and your data stays intact." },
  { q: "Do I need my own API keys?", a: "For the social networks, yes — the site operator configures the developer apps. For the AI assistant on Pro, the server uses an AI provider key configured by the operator." },
  { q: "Is there a free trial for Pro?", a: "Yes. The first 100 accounts get the Pro plan free for 2 months, with no card and no payment. When the 2 months end, the workspace returns to the Free plan and your data stays intact. Pro billing is enabled once payments are configured on this server, and no charge is made before that." },
];

export default async function PricingPage() {
  const plans = await getAllPlans();
  const earlyAccess = await earlyAccessStatus();
  return (
    <div>
      <section className="relative overflow-hidden">
        <div className="absolute inset-0 bg-canvas -z-10" />
        <div className="absolute inset-0 grid-lines -z-10 opacity-50" />
        <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8 pt-16 pb-10 text-center">
          <span className="badge badge-violet">Pricing</span>
          <h1 className="mt-5 font-[family-name:var(--font-display)] text-4xl sm:text-5xl font-bold tracking-tight">Simple pricing that grows with your audience</h1>
          <p className="mt-5 text-lg" style={{ color: "var(--muted)" }}>
            Start free with 20 publishing actions per month. Upgrade to Pro for more profiles, more actions, AI drafting and advanced analytics.
          </p>
        </div>
      </section>
      <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 pb-16">
        <div className="max-w-4xl mx-auto mb-8 card p-4 text-center text-sm" style={{ color: "var(--muted)" }}>
          <strong style={{ color: "var(--fg)" }}>Early access:</strong> the first {earlyAccess.limit} accounts get the Pro plan free for {earlyAccess.months} months. No card is needed.{" "}
          {earlyAccess.remaining > 0 ? `${earlyAccess.remaining} of ${earlyAccess.limit} spots are left.` : `All ${earlyAccess.limit} spots are taken.`}
        </div>
        <PricingTable plans={plans} earlyAccess={earlyAccess} />
      </section>
      <section className="mx-auto max-w-3xl px-4 sm:px-6 lg:px-8 pb-20">
        <h2 className="font-[family-name:var(--font-display)] text-2xl font-bold tracking-tight text-center mb-6">Pricing questions</h2>
        <div className="space-y-3">
          {FAQ.map((f) => (
            <details key={f.q} className="card p-5 group">
              <summary className="cursor-pointer font-semibold text-sm list-none flex items-center justify-between gap-3">
                {f.q}
                <span className="text-lg leading-none transition-transform group-open:rotate-45" style={{ color: "var(--primary)" }}>+</span>
              </summary>
              <p className="mt-3 text-sm leading-relaxed" style={{ color: "var(--muted)" }}>{f.a}</p>
            </details>
          ))}
        </div>
        <p className="text-center text-sm mt-8" style={{ color: "var(--muted)" }}>
          Still unsure? <Link href="/contact" className="underline" style={{ color: "var(--primary)" }}>Talk to us</Link>.
        </p>
      </section>
    </div>
  );
}
