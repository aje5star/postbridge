"use client";

import Link from "next/link";
import { useState } from "react";
import { Check, Minus } from "lucide-react";
import type { PlanLimits } from "@/lib/defaults";

const ROWS: { label: string; value: (p: PlanLimits) => string | boolean }[] = [
  { label: "Private workspaces", value: (p) => String(p.maxWorkspaces) },
  { label: "Connected social profiles", value: (p) => String(p.maxSocialAccounts) },
  { label: "Publishing actions per month", value: (p) => String(p.maxPublishesPerMonth) },
  { label: "Media files per post", value: (p) => String(p.maxMediaPerPost) },
  { label: "Upload size limit", value: (p) => `${p.maxUploadMb} MB` },
  { label: "Draft management", value: () => true },
  { label: "Basic scheduling", value: () => true },
  { label: "Publishing history", value: () => true },
  { label: "Advanced scheduling (best-hour hints)", value: (p) => p.advancedScheduling },
  { label: "AI-assisted content", value: (p) => (p.aiAssistant ? `Yes · ${p.aiGenerationsPerMonth} drafts / month` : false) },
  { label: "Video clipper (long video to short reels)", value: (p) => p.videoClipper },
  { label: "Auto-captured highlight clips", value: (p) => (p.videoClipper ? `Yes · ${p.clipsPerMonth} clips / month` : false) },
  { label: "Advanced analytics (30 days)", value: (p) => p.advancedAnalytics },
  { label: "Priority support", value: (p) => p.prioritySupport },
];

export function PricingTable({ plans, earlyAccess }: { plans: { free: PlanLimits; pro: PlanLimits }; earlyAccess?: { limit: number; months: number; remaining: number } }) {
  const [yearly, setYearly] = useState(false);
  return (
    <div>
      <div className="flex items-center justify-center gap-3 mb-10">
        <button type="button" onClick={() => setYearly(false)} className={`chip ${!yearly ? "chip-active" : ""}`} aria-pressed={!yearly}>
          Monthly
        </button>
        <button type="button" onClick={() => setYearly(true)} className={`chip ${yearly ? "chip-active" : ""}`} aria-pressed={yearly}>
          Yearly <span className="badge badge-green !py-0 !px-1.5">2 months free</span>
        </button>
      </div>

      <div className="grid gap-5 md:grid-cols-2 max-w-4xl mx-auto">
        {(["free", "pro"] as const).map((key) => {
          const plan = plans[key];
          const pro = key === "pro";
          const price = yearly ? plan.priceYearly : plan.priceMonthly;
          return (
            <div key={key} className={`card p-6 sm:p-7 relative flex flex-col ${pro ? "!border-[color:color-mix(in_srgb,var(--primary)_55%,transparent)]" : ""}`} style={pro ? { boxShadow: "var(--shadow-glow)" } : undefined}>
              {pro && <span className="absolute -top-3 left-6 badge badge-violet !bg-[color:var(--surface-solid)]">Most popular</span>}
              <h3 className="font-[family-name:var(--font-display)] text-xl font-semibold">{plan.name}</h3>
              <p className="mt-1 text-sm" style={{ color: "var(--muted)" }}>{plan.tagline}</p>
              <div className="mt-5 flex items-baseline gap-1.5">
                <span className="font-[family-name:var(--font-display)] text-4xl font-bold">${price}</span>
                <span className="text-sm" style={{ color: "var(--muted)" }}>/ {yearly ? "year" : "month"}</span>
              </div>
              <ul className="mt-5 space-y-2.5 text-sm flex-1">
                {plan.features.map((f) => (
                  <li key={f} className="flex gap-2.5">
                    <Check size={16} className="shrink-0 mt-0.5" style={{ color: pro ? "var(--primary-2)" : "var(--success)" }} />
                    <span>{f}</span>
                  </li>
                ))}
              </ul>
              <Link href={`/register?plan=${key}`} className={`btn mt-6 w-full ${pro ? "btn-primary" : "btn-secondary"}`}>
                {pro ? "Start with Pro" : "Get Started Free"}
              </Link>
              <p className="mt-2 text-center text-xs" style={{ color: "var(--subtle)" }}>
                {pro
                  ? earlyAccess && earlyAccess.remaining > 0
                    ? `Free for the first ${earlyAccess.limit} accounts for ${earlyAccess.months} months.`
                    : "Checkout is enabled once payments are configured on this server."
                  : "No credit card needed."}
              </p>
            </div>
          );
        })}
      </div>

      <div className="max-w-4xl mx-auto mt-12 card overflow-hidden">
        <div className="grid grid-cols-[1.6fr_0.7fr_0.7fr] sm:grid-cols-[2fr_1fr_1fr] px-4 sm:px-6 py-3 text-xs font-semibold uppercase tracking-wider" style={{ background: "var(--surface-2)", color: "var(--subtle)" }}>
          <span>Compare plans</span>
          <span className="text-center">Free</span>
          <span className="text-center">Pro</span>
        </div>
        {ROWS.map((row, i) => {
          const a = row.value(plans.free);
          const b = row.value(plans.pro);
          const cell = (v: string | boolean) =>
            typeof v === "boolean" ? (
              v ? <Check size={16} className="mx-auto" style={{ color: "var(--success)" }} /> : <Minus size={16} className="mx-auto" style={{ color: "var(--subtle)" }} />
            ) : (
              <span className="text-sm font-medium">{v}</span>
            );
          return (
            <div key={row.label} className="grid grid-cols-[1.6fr_0.7fr_0.7fr] sm:grid-cols-[2fr_1fr_1fr] items-center px-4 sm:px-6 py-3 text-sm" style={{ borderTop: i === 0 ? "none" : "1px solid var(--border)" }}>
              <span style={{ color: "var(--muted)" }}>{row.label}</span>
              <span className="text-center">{cell(a)}</span>
              <span className="text-center">{cell(b)}</span>
            </div>
          );
        })}
      </div>
      <p className="text-center text-xs mt-4" style={{ color: "var(--subtle)" }}>
        Plan limits are configurable by the site administrator and may be adjusted over time.
      </p>
    </div>
  );
}
