"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Check, CreditCard, Settings2, ExternalLink, ArrowRight, Sparkles, Info } from "lucide-react";
import { Alert, Spinner, StatusBadge, PageLoader, ProgressBar } from "@/components/ui";
import type { PlanLimits } from "@/lib/defaults";

type BillingData = {
  plans: { free: PlanLimits; pro: PlanLimits };
  planKey: string;
  workspace: { id: string; name: string; plan: string };
  usage: {
    plan: PlanLimits;
    planKey: string;
    publishes: { used: number; limit: number; resetAt: string };
    socialAccounts: { used: number; limit: number };
    workspaces: { used: number; limit: number };
    aiGenerations: { used: number; limit: number };
  };
  subscription: { plan: string; status: string; interval: string | null; currentPeriodEnd: string | null; cancelAtPeriodEnd: boolean; hasCustomer: boolean; hasStripeSubscription: boolean } | null;
  earlyAccess: { limit: number; months: number; used: number; remaining: number };
  billing: { configured: boolean; monthlyPriceSet: boolean; yearlyPriceSet: boolean; webhookSet: boolean; paymentsLive: boolean };
};

function BillingInner() {
  const router = useRouter();
  const sp = useSearchParams();
  const [data, setData] = useState<BillingData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [yearly, setYearly] = useState(false);
  const [busy, setBusy] = useState<"checkout" | "portal" | null>(null);
  const [notice, setNotice] = useState<{ kind: "success" | "error" | "info"; text: string } | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/billing");
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error ?? "Could not load billing.");
      setData(json);
      setError(null);
    } catch (e: any) {
      setError(e?.message ?? "Could not load billing.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (sp.get("checkout") === "success") {
      setNotice({ kind: "info", text: "Checkout completed. Your plan updates as soon as Stripe confirms the subscription (a few seconds). Refresh if it still shows Free." });
      const t = setTimeout(() => load(), 2500);
      router.replace("/dashboard/billing");
      return () => clearTimeout(t);
    }
    if (sp.get("checkout") === "cancelled") {
      setNotice({ kind: "info", text: "Checkout was cancelled. No charge was made." });
      router.replace("/dashboard/billing");
    }
  }, [sp, load, router]);

  async function startCheckout() {
    if (!data) return;
    setBusy("checkout");
    setNotice(null);
    try {
      const res = await fetch("/api/billing/checkout", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ interval: yearly ? "year" : "month" }) });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (json.code === "already_pro") {
          await load();
        }
        setNotice({ kind: "error", text: json.error ?? "Checkout could not be started." });
        return;
      }
      if (json.url) window.location.href = json.url;
    } catch {
      setNotice({ kind: "error", text: "Network error. Try again." });
    } finally {
      setBusy(null);
    }
  }

  async function openPortal() {
    setBusy("portal");
    setNotice(null);
    try {
      const res = await fetch("/api/billing/portal", { method: "POST" });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setNotice({ kind: "error", text: json.error ?? "Billing portal could not be opened." });
        return;
      }
      if (json.url) window.location.href = json.url;
    } catch {
      setNotice({ kind: "error", text: "Network error. Try again." });
    } finally {
      setBusy(null);
    }
  }

  if (loading) return <PageLoader label="Loading billing" />;
  if (error || !data) return <div className="space-y-3"><Alert kind="error">{error ?? "Billing unavailable."}</Alert><button className="btn btn-primary" onClick={load}>Try again</button></div>;

  const isPro = data.planKey === "pro";
  const plan = data.usage.plan;
  const priceShown = isPro ? data.plans.pro : data.plans.free;
  const isEarlyAccess = data.subscription?.status === "trialing" && !data.subscription?.hasStripeSubscription;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-[family-name:var(--font-display)] text-2xl sm:text-3xl font-bold tracking-tight">Billing</h1>
        <p className="mt-1 text-sm" style={{ color: "var(--muted)" }}>Manage your plan, see what counts against your limits and upgrade when you need more.</p>
      </div>

      {notice && <Alert kind={notice.kind} onClose={() => setNotice(null)}>{notice.text}</Alert>}

      {isEarlyAccess && data.subscription?.currentPeriodEnd ? (
        <Alert kind="success" title="Early access: Pro is free for 2 months">
          Your Pro plan is free until {new Date(data.subscription.currentPeriodEnd).toLocaleDateString()}. No card is needed and nothing is charged. After that date the workspace moves to the Free plan.
        </Alert>
      ) : !isPro && data.earlyAccess.remaining > 0 ? (
        <Alert kind="info" title={`Early access: Pro is free for ${data.earlyAccess.months} months`}>
          The first {data.earlyAccess.limit} accounts get the Pro plan free. {data.earlyAccess.remaining} of {data.earlyAccess.limit} spots are left.
        </Alert>
      ) : null}

      {!data.billing.configured && (
        <Alert kind="info" title="Payments are not enabled on this server yet">
          No real payment can be processed here. To enable Pro checkout, the server operator adds <span className="mono text-xs">STRIPE_SECRET_KEY</span>, <span className="mono text-xs">STRIPE_WEBHOOK_SECRET</span> and the two Pro price IDs (<span className="mono text-xs">STRIPE_PRICE_PRO_MONTHLY</span>, <span className="mono text-xs">STRIPE_PRICE_PRO_YEARLY</span>), then registers the webhook endpoint <span className="mono text-xs">/api/billing/webhook</span>. Until then this page shows the current plan without charging anyone.
          <div className="mt-2 flex flex-wrap gap-2 text-xs" style={{ color: "var(--muted)" }}>
            <span className={`badge ${data.billing.monthlyPriceSet ? "badge-green" : ""}`}>Monthly price {data.billing.monthlyPriceSet ? "set" : "missing"}</span>
            <span className={`badge ${data.billing.yearlyPriceSet ? "badge-green" : ""}`}>Yearly price {data.billing.yearlyPriceSet ? "set" : "missing"}</span>
            <span className={`badge ${data.billing.webhookSet ? "badge-green" : ""}`}>Webhook secret {data.billing.webhookSet ? "set" : "missing"}</span>
          </div>
        </Alert>
      )}

      <div className="grid lg:grid-cols-[1.1fr_1fr] gap-5 items-start">
        {/* current plan */}
        <section className="card p-5 sm:p-6">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider" style={{ color: "var(--subtle)" }}>Current plan</p>
              <h2 className="mt-1 font-[family-name:var(--font-display)] text-2xl font-bold inline-flex items-center gap-2.5">
                {plan.name} <StatusBadge status={data.planKey} />
              </h2>
              <p className="mt-1 text-sm" style={{ color: "var(--muted)" }}>{data.workspace.name}</p>
            </div>
            <div className="w-11 h-11 rounded-xl brand-gradient text-white flex items-center justify-center shrink-0"><CreditCard size={20} /></div>
          </div>

          {data.subscription && (
            <div className="mt-4 rounded-xl border p-3.5 text-sm" style={{ borderColor: "var(--border)", background: "var(--surface)" }}>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                <span style={{ color: "var(--muted)" }}>Subscription status:</span>
                <StatusBadge status={data.subscription.status} />
                {data.subscription.interval && <span style={{ color: "var(--muted)" }}>Billed {data.subscription.interval === "year" ? "yearly" : "monthly"}</span>}
              </div>
              {data.subscription.currentPeriodEnd && (
                <p className="mt-1.5 text-xs" style={{ color: "var(--muted)" }}>
                  {isEarlyAccess
                    ? `Free until ${new Date(data.subscription.currentPeriodEnd).toLocaleDateString()}. After that the workspace moves to the Free plan.`
                    : `${data.subscription.cancelAtPeriodEnd ? "Ends" : "Renews"} on ${new Date(data.subscription.currentPeriodEnd).toLocaleDateString()}`}
                </p>
              )}
              {isPro && data.subscription.hasCustomer && data.billing.configured && (
                <button type="button" className="btn btn-secondary btn-sm mt-3" onClick={openPortal} disabled={busy !== null}>
                  {busy === "portal" ? <Spinner /> : <ExternalLink size={13} />} Manage billing &amp; invoices
                </button>
              )}
              {!data.subscription.hasStripeSubscription && data.subscription.plan === "pro" && !isEarlyAccess && (
                <p className="mt-2 text-xs" style={{ color: "var(--subtle)" }}>Pro was granted without a Stripe subscription (for example by an administrator).</p>
              )}
            </div>
          )}

          <div className="mt-5 space-y-4">
            <div>
              <div className="flex items-center justify-between text-sm mb-1.5"><span style={{ color: "var(--muted)" }}>Publishing actions this month</span><span className="font-semibold">{data.usage.publishes.used} / {data.usage.publishes.limit}</span></div>
              <ProgressBar value={data.usage.publishes.used} max={data.usage.publishes.limit} />
            </div>
            <div>
              <div className="flex items-center justify-between text-sm mb-1.5"><span style={{ color: "var(--muted)" }}>Connected social profiles</span><span className="font-semibold">{data.usage.socialAccounts.used} / {data.usage.socialAccounts.limit}</span></div>
              <ProgressBar value={data.usage.socialAccounts.used} max={data.usage.socialAccounts.limit} />
            </div>
            <div>
              <div className="flex items-center justify-between text-sm mb-1.5"><span style={{ color: "var(--muted)" }}>Workspaces</span><span className="font-semibold">{data.usage.workspaces.used} / {data.usage.workspaces.limit}</span></div>
              <ProgressBar value={data.usage.workspaces.used} max={data.usage.workspaces.limit} />
            </div>
            <div>
              <div className="flex items-center justify-between text-sm mb-1.5"><span style={{ color: "var(--muted)" }}>AI generations</span><span className="font-semibold">{data.usage.plan.aiAssistant ? `${data.usage.aiGenerations.used} / ${data.usage.aiGenerations.limit}` : "Not included"}</span></div>
              {data.usage.plan.aiAssistant && <ProgressBar value={data.usage.aiGenerations.used} max={data.usage.aiGenerations.limit} />}
            </div>
          </div>
          <p className="mt-4 text-xs" style={{ color: "var(--subtle)" }}>Limits on your plan: ${priceShown.priceMonthly}/month · {priceShown.maxPublishesPerMonth} publishes · {priceShown.maxSocialAccounts} profiles · {priceShown.maxUploadMb} MB uploads.</p>
        </section>

        {/* upgrade */}
        <section className="card p-5 sm:p-6">
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-[family-name:var(--font-display)] text-lg font-semibold inline-flex items-center gap-2"><Sparkles size={17} style={{ color: "var(--primary-2)" }} /> {isPro ? "Your Pro plan" : "Upgrade to Pro"}</h2>
            {!isPro && (
              <div className="flex gap-1.5">
                <button type="button" className={`chip ${!yearly ? "chip-active" : ""}`} onClick={() => setYearly(false)}>Monthly</button>
                <button type="button" className={`chip ${yearly ? "chip-active" : ""}`} onClick={() => setYearly(true)}>Yearly</button>
              </div>
            )}
          </div>

          {isPro ? (
            <ul className="mt-4 space-y-2.5 text-sm">
              {data.plans.pro.features.map((f) => (
                <li key={f} className="flex gap-2.5"><Check size={16} className="shrink-0 mt-0.5" style={{ color: "var(--primary-2)" }} /> {f}</li>
              ))}
            </ul>
          ) : (
            <>
              <div className="mt-4 flex items-baseline gap-1.5">
                <span className="font-[family-name:var(--font-display)] text-4xl font-bold">${yearly ? data.plans.pro.priceYearly : data.plans.pro.priceMonthly}</span>
                <span className="text-sm" style={{ color: "var(--muted)" }}>/ {yearly ? "year" : "month"}</span>
              </div>
              <ul className="mt-4 space-y-2.5 text-sm">
                {data.plans.pro.features.map((f) => (
                  <li key={f} className="flex gap-2.5"><Check size={16} className="shrink-0 mt-0.5" style={{ color: "var(--primary-2)" }} /> {f}</li>
                ))}
              </ul>
              <button type="button" className="btn btn-primary btn-lg w-full mt-5" onClick={startCheckout} disabled={busy !== null || !data.billing.configured}>
                {busy === "checkout" ? <Spinner /> : <ArrowRight size={16} />}
                {data.billing.configured ? `Upgrade to Pro · ${yearly ? "yearly" : "monthly"}` : "Checkout unavailable until Stripe is configured"}
              </button>
              {data.billing.configured && !data.billing.yearlyPriceSet && yearly && (
                <p className="mt-2 text-xs" style={{ color: "var(--warning)" }}>The yearly price is not configured on this server. Choose monthly or ask the operator to add STRIPE_PRICE_PRO_YEARLY.</p>
              )}
              <p className="mt-2 text-[11px] text-center" style={{ color: "var(--subtle)" }}>Secure checkout by Stripe. Cancel anytime from the billing portal.</p>
            </>
          )}

          <div className="mt-5 rounded-xl border p-3 text-xs flex gap-2.5" style={{ borderColor: "var(--border)", background: "var(--surface)", color: "var(--muted)" }}>
            <Info size={14} className="shrink-0 mt-0.5" style={{ color: "var(--primary)" }} />
            <span>Plan limits are set by the site administrator and can change without a code update. Renewals, cancellations and failed payments are handled by Stripe webhooks and reflected here.</span>
          </div>
          {!data.billing.webhookSet && data.billing.configured && (
            <p className="mt-2 text-xs inline-flex items-center gap-1.5" style={{ color: "var(--warning)" }}><Settings2 size={12} /> STRIPE_WEBHOOK_SECRET is missing, so subscription changes will not sync until it is set.</p>
          )}
        </section>
      </div>
    </div>
  );
}

export function BillingClient() {
  return (
    <Suspense fallback={<PageLoader label="Loading billing" />}>
      <BillingInner />
    </Suspense>
  );
}
