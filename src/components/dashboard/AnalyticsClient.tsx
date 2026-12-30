"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { BarChart3, CheckCircle2, XCircle, Clock, Activity, RefreshCw, TrendingUp, Lock, ArrowRight } from "lucide-react";
import { Alert, PageLoader, StatusBadge, ProgressBar, EmptyState } from "@/components/ui";
import { PlatformBadge } from "@/components/PlatformIcon";
import type { PlatformId } from "@/lib/platforms";

type Analytics = {
  advanced: boolean;
  plan: string;
  byPlatform: { platform: string; name: string; published: number; failed: number; active: number; drafts: number }[];
  daily: { day: string; published: number; failed: number }[];
  days: number;
  bestHours: { hour: number; count: number }[];
  totals: { total: number; published: number; failed: number; active: number; successRate: number | null };
  monthly: { used: number; limit: number; resetAt: string };
  attempts: any[];
};

export function AnalyticsClient() {
  const [data, setData] = useState<Analytics | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/analytics");
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error ?? "Could not load analytics.");
      setData(json);
      setError(null);
    } catch (e: any) {
      setError(e?.message ?? "Could not load analytics.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  if (loading) return <PageLoader label="Crunching your numbers" />;
  if (error || !data) return <div className="space-y-3"><Alert kind="error">{error ?? "Analytics unavailable."}</Alert><button className="btn btn-primary" onClick={load}>Try again</button></div>;

  const maxDaily = Math.max(1, ...data.daily.map((d) => d.published + d.failed));
  const maxPlatform = Math.max(1, ...data.byPlatform.map((p) => p.published + p.failed + p.active + p.drafts));
  const cards = [
    { label: "Destination records", value: data.totals.total, icon: Activity },
    { label: "Confirmed published", value: data.totals.published, icon: CheckCircle2, tone: "var(--success)" },
    { label: "Failed", value: data.totals.failed, icon: XCircle, tone: "var(--danger)" },
    { label: "Success rate", value: data.totals.successRate === null ? "—" : `${data.totals.successRate}%`, icon: TrendingUp, tone: "var(--primary)" },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-[family-name:var(--font-display)] text-2xl sm:text-3xl font-bold tracking-tight">Analytics</h1>
          <p className="mt-1 text-sm" style={{ color: "var(--muted)" }}>Every number comes from real destination records and platform confirmations.</p>
        </div>
        <button type="button" className="btn btn-secondary btn-sm" onClick={load}><RefreshCw size={14} /> Refresh</button>
      </div>

      {!data.advanced && (
        <Alert kind="info" title="You are viewing basic analytics" action={<Link href="/dashboard/billing" className="btn btn-primary btn-sm"><Lock size={13} /> Upgrade to Pro <ArrowRight size={13} /></Link>}>
          The {data.plan === "free" ? "Free" : data.plan} plan shows 7-day volume and platform totals. Pro unlocks 30-day history, best-hour hints and advanced breakdowns.
        </Alert>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {cards.map((c) => (
          <div key={c.label} className="card p-4 sm:p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs sm:text-sm font-medium" style={{ color: "var(--muted)" }}>{c.label}</span>
              <c.icon size={16} style={{ color: c.tone ?? "var(--muted)" }} />
            </div>
            <p className="mt-2 font-[family-name:var(--font-display)] text-3xl font-bold">{c.value}</p>
          </div>
        ))}
      </div>

      <div className="grid lg:grid-cols-5 gap-4 sm:gap-6">
        {/* daily volume */}
        <section className="card p-5 lg:col-span-3">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-[family-name:var(--font-display)] font-semibold">Publishing volume · last {data.days} days</h2>
            <div className="flex items-center gap-3 text-xs" style={{ color: "var(--muted)" }}>
              <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm" style={{ background: "var(--success)" }} /> Published</span>
              <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm" style={{ background: "var(--danger)" }} /> Failed</span>
            </div>
          </div>
          {data.daily.length === 0 ? (
            <EmptyState icon={<BarChart3 size={22} />} title="No publishing activity yet" description="Publish or schedule posts and daily results will appear here." action={<Link href="/dashboard/create" className="btn btn-primary btn-sm">Create a post</Link>} />
          ) : (
            <div className="flex items-end gap-1.5 h-48 pt-2" role="img" aria-label="Daily publishing volume chart">
              {data.daily.map((d) => {
                const total = d.published + d.failed;
                return (
                  <div key={d.day} className="flex-1 flex flex-col items-center gap-1.5 group min-w-0" title={`${d.day}: ${d.published} published, ${d.failed} failed`}>
                    <div className="w-full flex flex-col justify-end gap-0.5" style={{ height: "100%" }}>
                      {d.failed > 0 && <div className="w-full rounded-t-sm" style={{ height: `${(d.failed / maxDaily) * 100}%`, background: "var(--danger)" }} />}
                      {d.published > 0 && <div className="w-full rounded-t-sm" style={{ height: `${(d.published / maxDaily) * 100}%`, background: "var(--success)", minHeight: 4 }} />}
                      {total === 0 && <div className="w-full rounded-t-sm" style={{ height: 2, background: "var(--border)" }} />}
                    </div>
                    <span className="text-[10px] hidden sm:block" style={{ color: "var(--subtle)" }}>{d.day.slice(8)}</span>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* monthly usage + best hours */}
        <div className="space-y-4 sm:space-y-6 lg:col-span-2">
          <section className="card p-5">
            <h2 className="font-[family-name:var(--font-display)] font-semibold mb-3">Monthly publishing actions</h2>
            <div className="flex items-baseline justify-between">
              <span className="font-[family-name:var(--font-display)] text-3xl font-bold">{data.monthly.used}<span className="text-base font-medium" style={{ color: "var(--muted)" }}> / {data.monthly.limit}</span></span>
              <StatusBadge status={data.plan} />
            </div>
            <div className="mt-3">
              <ProgressBar value={data.monthly.used} max={data.monthly.limit} tone={data.monthly.used >= data.monthly.limit ? "red" : data.monthly.used / Math.max(1, data.monthly.limit) > 0.8 ? "amber" : "blue"} />
            </div>
            <p className="mt-2 text-xs" style={{ color: "var(--subtle)" }}>Resets {new Date(data.monthly.resetAt).toLocaleDateString(undefined, { month: "long", day: "numeric" })}. Only confirmed publishes count.</p>
          </section>

          <section className="card p-5">
            <h2 className="font-[family-name:var(--font-display)] font-semibold mb-3 inline-flex items-center gap-2"><Clock size={16} style={{ color: "var(--primary)" }} /> Best publishing hours</h2>
            {data.bestHours.length > 0 ? (
              <ul className="space-y-2">
                {data.bestHours.map((h, i) => (
                  <li key={h.hour} className="flex items-center justify-between text-sm">
                    <span><span className="badge badge-violet mr-2">#{i + 1}</span>{String(h.hour).padStart(2, "0")}:00 – {String((h.hour + 1) % 24).padStart(2, "0")}:00 UTC</span>
                    <span style={{ color: "var(--muted)" }}>{h.count} published</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm" style={{ color: "var(--muted)" }}>
                {data.advanced ? "Not enough published posts yet to find your best hours." : "Best-hour hints are available on Pro."}
              </p>
            )}
          </section>
        </div>
      </div>

      {/* per-platform */}
      <section className="card p-5">
        <h2 className="font-[family-name:var(--font-display)] font-semibold mb-4">By platform</h2>
        {data.byPlatform.length === 0 ? (
          <EmptyState title="No destination data yet" description="Add destinations to a post to see per-platform results." />
        ) : (
          <div className="space-y-3.5">
            {data.byPlatform.map((p) => {
              const total = p.published + p.failed + p.active + p.drafts;
              return (
                <div key={p.platform} className="flex items-center gap-3">
                  <div className="flex items-center gap-2.5 w-36 shrink-0">
                    <PlatformBadge platform={p.platform as PlatformId} size={28} iconSize={13} rounded="rounded-lg" />
                    <span className="text-sm font-medium truncate">{p.name}</span>
                  </div>
                  <div className="flex-1 h-2.5 rounded-full overflow-hidden flex" style={{ background: "var(--surface-2)" }} title={`${p.published} published · ${p.failed} failed · ${p.active} active · ${p.drafts} drafts`}>
                    <span style={{ width: `${(p.published / maxPlatform) * 100}%`, background: "var(--success)" }} />
                    <span style={{ width: `${(p.failed / maxPlatform) * 100}%`, background: "var(--danger)" }} />
                    <span style={{ width: `${(p.active / maxPlatform) * 100}%`, background: "var(--primary)" }} />
                    <span style={{ width: `${(p.drafts / maxPlatform) * 100}%`, background: "var(--subtle)" }} />
                  </div>
                  <div className="hidden sm:flex items-center gap-3 text-xs w-64 justify-end shrink-0" style={{ color: "var(--muted)" }}>
                    <span title="Published"><strong style={{ color: "var(--success)" }}>{p.published}</strong> pub</span>
                    <span title="Failed"><strong style={{ color: "var(--danger)" }}>{p.failed}</strong> fail</span>
                    <span title="Active"><strong style={{ color: "var(--primary)" }}>{p.active}</strong> active</span>
                    <span title="Drafts">{p.drafts} draft</span>
                  </div>
                  <span className="sm:hidden text-xs w-8 text-right" style={{ color: "var(--muted)" }}>{total}</span>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* recent attempts */}
      <section className="card p-5">
        <h2 className="font-[family-name:var(--font-display)] font-semibold mb-4">Recent publishing attempts</h2>
        {data.attempts.length === 0 ? (
          <EmptyState title="No attempts recorded yet" description="Each time the worker contacts a platform, the attempt is logged here." />
        ) : (
          <div className="overflow-x-auto scrollbar-thin -mx-2 px-2">
            <table className="w-full text-sm min-w-[640px]">
              <thead>
                <tr className="text-left text-xs uppercase tracking-wider" style={{ color: "var(--subtle)" }}>
                  <th className="py-2 pr-4 font-semibold">Destination</th>
                  <th className="py-2 pr-4 font-semibold">Attempt</th>
                  <th className="py-2 pr-4 font-semibold">Result</th>
                  <th className="py-2 pr-4 font-semibold">Duration</th>
                  <th className="py-2 font-semibold">Started</th>
                </tr>
              </thead>
              <tbody>
                {data.attempts.map((a) => (
                  <tr key={a.id} style={{ borderTop: "1px solid var(--border)" }}>
                    <td className="py-2.5 pr-4">
                      <div className="flex items-center gap-2">
                        {a.platform && <PlatformBadge platform={a.platform as PlatformId} size={24} iconSize={11} rounded="rounded-md" />}
                        <span className="truncate max-w-[160px]">{a.account_name ?? a.platform ?? "Unknown"}</span>
                      </div>
                    </td>
                    <td className="py-2.5 pr-4">#{a.attempt_number}</td>
                    <td className="py-2.5 pr-4">
                      <StatusBadge status={a.status} />
                      {a.error_message && <p className="text-xs mt-1 max-w-[280px] break-words" style={{ color: "var(--danger)" }}>{a.error_message}</p>}
                    </td>
                    <td className="py-2.5 pr-4 text-xs" style={{ color: "var(--muted)" }}>{a.duration_ms != null ? `${(a.duration_ms / 1000).toFixed(1)}s` : "—"}</td>
                    <td className="py-2.5 text-xs" style={{ color: "var(--muted)" }}>{new Date(a.started_at).toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
