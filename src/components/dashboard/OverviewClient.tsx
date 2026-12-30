"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  Link2, Send, Clock, FileText, AlertTriangle, Plus, ArrowRight, RefreshCw, CalendarClock, CheckCircle2, Activity, Sparkles, TrendingUp, CircleAlert,
} from "lucide-react";
import { StatusBadge, PageLoader, Alert, ProgressBar, EmptyState } from "@/components/ui";
import { PlatformBadge } from "@/components/PlatformIcon";
import type { PlatformId } from "@/lib/platforms";

type Dashboard = {
  workspace: { id: string; name: string; plan: string };
  user: { email: string; fullName: string; role: string };
  stats: { socialAccounts: number; needsReauth: number; publishedThisMonth: number; publishedTotal: number; scheduled: number; drafts: number; failed: number; totalPosts: number };
  usage: {
    plan: { name: string; maxPublishesPerMonth: number; maxSocialAccounts: number; maxWorkspaces: number; aiAssistant: boolean };
    planKey: string;
    publishes: { used: number; limit: number; periodStart: string; resetAt: string };
    socialAccounts: { used: number; limit: number };
    workspaces: { used: number; limit: number };
    aiGenerations: { used: number; limit: number };
  };
  accounts: { id: string; platform: string; platformName: string; accountName: string; accountHandle: string | null; status: string; tokenState: string }[];
  upcoming: any[];
  recent: any[];
  activity: { id: string; action: string; entity_type: string | null; metadata: string; created_at: string; user_email: string | null }[];
  unread: number;
  failedDestinations: { id: string; platform: string; error_message: string | null; error_code: string | null; updated_at: string; account_name: string | null }[];
};

function humanizeAction(action: string): string {
  const map: Record<string, string> = {
    "auth.registered": "Account registered",
    "auth.logged_in": "Signed in",
    "auth.logged_out": "Signed out",
    "post.saved_draft": "Saved a draft",
    "post.scheduled": "Scheduled a post",
    "post.publish_requested": "Requested publishing",
    "post.deleted": "Deleted a post",
    "post.schedule_cancelled": "Cancelled a schedule",
    "social.connected": "Connected a social account",
    "social.reconnected": "Reconnected a social account",
    "social.disconnected": "Disconnected a social account",
    "social.validated": "Validated a connection",
    "social.token_refreshed": "Refreshed a token",
    "media.uploaded": "Uploaded media",
    "media.deleted": "Deleted media",
    "workspace.created": "Created a workspace",
    "workspace.renamed": "Renamed the workspace",
    "profile.updated": "Updated the profile",
    "auth.password_changed": "Changed password",
    "publish.retry_requested": "Retried a failed destination",
  };
  return map[action] ?? action.replace(/[._]/g, " ");
}

export function OverviewClient() {
  const [data, setData] = useState<Dashboard | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async (silent = false) => {
    if (silent) setRefreshing(true);
    else setLoading(true);
    try {
      const res = await fetch("/api/dashboard");
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error ?? "Could not load your dashboard.");
      setData(json);
      setError(null);
    } catch (e: any) {
      setError(e?.message ?? "Could not load your dashboard.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    load();
    const onFocus = () => load(true);
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [load]);

  if (loading) return <PageLoader label="Loading your workspace" />;
  if (error || !data) {
    return (
      <div className="space-y-4">
        <Alert kind="error" title="Dashboard unavailable">{error ?? "Unknown error"}</Alert>
        <button className="btn btn-primary" onClick={() => load()}><RefreshCw size={15} /> Try again</button>
      </div>
    );
  }

  const { stats, usage, accounts, activity, failedDestinations } = data;
  const firstName = (data.user.fullName || data.user.email).split(/[\s@]/)[0];
  const pct = usage.publishes.limit > 0 ? usage.publishes.used / usage.publishes.limit : 0;
  const statCards = [
    { label: "Connected accounts", value: stats.socialAccounts, icon: Link2, href: "/dashboard/accounts", sub: usage.planKey === "pro" ? "Pro plan" : `of ${usage.socialAccounts.limit} on ${usage.plan.name}`, tone: "blue" },
    { label: "Published this month", value: stats.publishedThisMonth, icon: Send, href: "/dashboard/published", sub: `${stats.publishedTotal} all-time destinations`, tone: "green" },
    { label: "Scheduled", value: stats.scheduled, icon: Clock, href: "/dashboard/scheduled", sub: "Waiting in the queue", tone: "violet" },
    { label: "Drafts", value: stats.drafts, icon: FileText, href: "/dashboard/drafts", sub: "Unfinished posts", tone: "blue" },
    { label: "Failed jobs", value: stats.failed, icon: AlertTriangle, href: "/dashboard/scheduled", sub: stats.failed > 0 ? "Needs attention" : "All clear", tone: stats.failed > 0 ? "red" : "green" },
  ];

  return (
    <div className="space-y-6">
      {/* header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm font-medium" style={{ color: "var(--primary)" }}>{data.workspace.name}</p>
          <h1 className="font-[family-name:var(--font-display)] text-2xl sm:text-3xl font-bold tracking-tight mt-0.5">Welcome back, {firstName}</h1>
          <p className="mt-1 text-sm" style={{ color: "var(--muted)" }}>Here is what is happening in your workspace right now.</p>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => load(true)} disabled={refreshing}>
            <RefreshCw size={14} className={refreshing ? "animate-spin" : ""} /> Refresh
          </button>
          <Link href="/dashboard/create" className="btn btn-primary"><Plus size={16} /> Create post</Link>
        </div>
      </div>

      {failedDestinations.length > 0 && (
        <Alert kind="warning" title={`${failedDestinations.length} destination${failedDestinations.length === 1 ? "" : "s"} failed to publish`} action={<Link href="/dashboard/scheduled" className="btn btn-secondary btn-sm">Open failed jobs <ArrowRight size={13} /></Link>}>
          {failedDestinations[0].account_name ? `${failedDestinations[0].account_name}: ` : ""}{failedDestinations[0].error_message ?? "The platform rejected the post."}
        </Alert>
      )}

      {/* stat cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-3 sm:gap-4">
        {statCards.map((c, i) => {
          const toneCls = c.tone === "red" ? "badge-red" : c.tone === "green" ? "badge-green" : c.tone === "violet" ? "badge-violet" : "badge-blue";
          return (
            <Link key={c.label} href={c.href} className="card card-hover p-4 sm:p-5 animate-fade-up block" style={{ animationDelay: `${i * 0.05}s` }}>
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs sm:text-sm font-medium" style={{ color: "var(--muted)" }}>{c.label}</span>
                <span className={`w-8 h-8 rounded-lg inline-flex items-center justify-center border ${toneCls}`}>
                  <c.icon size={15} />
                </span>
              </div>
              <p className="mt-2 font-[family-name:var(--font-display)] text-3xl font-bold">{c.value}</p>
              <p className="mt-0.5 text-xs" style={{ color: "var(--subtle)" }}>{c.sub}</p>
            </Link>
          );
        })}
      </div>

      <div className="grid lg:grid-cols-3 gap-4 sm:gap-6">
        {/* usage */}
        <section className="card p-5 sm:p-6 lg:col-span-1">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-[family-name:var(--font-display)] font-semibold">Monthly usage</h2>
            <StatusBadge status={usage.planKey} />
          </div>
          <div className="space-y-4">
            <div>
              <div className="flex items-center justify-between text-sm mb-1.5">
                <span style={{ color: "var(--muted)" }}>Publishing actions</span>
                <span className="font-semibold">{usage.publishes.used} / {usage.publishes.limit}</span>
              </div>
              <ProgressBar value={usage.publishes.used} max={usage.publishes.limit} tone={pct >= 1 ? "red" : pct > 0.8 ? "amber" : "blue"} />
              <p className="mt-1.5 text-xs" style={{ color: "var(--subtle)" }}>Resets on {new Date(usage.publishes.resetAt).toLocaleDateString(undefined, { month: "long", day: "numeric" })}</p>
            </div>
            <div>
              <div className="flex items-center justify-between text-sm mb-1.5">
                <span style={{ color: "var(--muted)" }}>Connected profiles</span>
                <span className="font-semibold">{usage.socialAccounts.used} / {usage.socialAccounts.limit}</span>
              </div>
              <ProgressBar value={usage.socialAccounts.used} max={usage.socialAccounts.limit} />
            </div>
            <div>
              <div className="flex items-center justify-between text-sm mb-1.5">
                <span style={{ color: "var(--muted)" }}>Workspaces</span>
                <span className="font-semibold">{usage.workspaces.used} / {usage.workspaces.limit}</span>
              </div>
              <ProgressBar value={usage.workspaces.used} max={usage.workspaces.limit} />
            </div>
            {usage.plan.aiAssistant && (
              <div>
                <div className="flex items-center justify-between text-sm mb-1.5">
                  <span style={{ color: "var(--muted)" }}>AI generations</span>
                  <span className="font-semibold">{usage.aiGenerations.used} / {usage.aiGenerations.limit}</span>
                </div>
                <ProgressBar value={usage.aiGenerations.used} max={usage.aiGenerations.limit} />
              </div>
            )}
          </div>
          {usage.planKey !== "pro" ? (
            <div className="mt-5 rounded-xl border p-3.5" style={{ borderColor: "color-mix(in srgb, var(--primary-2) 35%, transparent)", background: "color-mix(in srgb, var(--primary-2) 8%, transparent)" }}>
              <p className="text-sm font-semibold inline-flex items-center gap-1.5"><Sparkles size={14} style={{ color: "var(--primary-2)" }} /> Need more reach?</p>
              <p className="mt-1 text-xs" style={{ color: "var(--muted)" }}>Pro gives you 10 profiles, 300 publishing actions per month, AI drafting and advanced analytics.</p>
              <Link href="/dashboard/billing" className="btn btn-primary btn-sm mt-3">Upgrade to Pro <ArrowRight size={13} /></Link>
            </div>
          ) : (
            <p className="mt-5 text-xs inline-flex items-center gap-1.5" style={{ color: "var(--success)" }}><CheckCircle2 size={13} /> Priority support is active on your plan.</p>
          )}
        </section>

        {/* accounts */}
        <section className="card p-5 sm:p-6 lg:col-span-2">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-[family-name:var(--font-display)] font-semibold">Connected social accounts</h2>
            <Link href="/dashboard/accounts" className="text-xs font-semibold underline" style={{ color: "var(--primary)" }}>Manage accounts</Link>
          </div>
          {accounts.length === 0 ? (
            <EmptyState
              icon={<Link2 size={22} />}
              title="No social accounts connected yet"
              description="Connect a network you have authorized. If a network is not configured on this server, its card shows what is missing."
              action={<Link href="/dashboard/accounts" className="btn btn-primary"><Link2 size={15} /> Open Social Accounts</Link>}
            />
          ) : (
            <div className="grid sm:grid-cols-2 gap-3">
              {accounts.map((a) => (
                <div key={a.id} className="flex items-center gap-3 rounded-xl border p-3" style={{ borderColor: "var(--border)", background: "var(--surface)" }}>
                  <PlatformBadge platform={a.platform as PlatformId} size={38} iconSize={17} />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold truncate">{a.accountName}</p>
                    <p className="text-xs truncate" style={{ color: "var(--muted)" }}>{a.platformName}{a.accountHandle ? ` · ${a.accountHandle}` : ""}</p>
                  </div>
                  <div className="flex flex-col items-end gap-1">
                    <StatusBadge status={a.status} />
                    {a.status === "connected" && a.tokenState !== "unknown" && <StatusBadge status={a.tokenState} />}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      <div className="grid lg:grid-cols-2 gap-4 sm:gap-6">
        {/* upcoming */}
        <section className="card p-5 sm:p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-[family-name:var(--font-display)] font-semibold inline-flex items-center gap-2"><CalendarClock size={17} style={{ color: "var(--primary)" }} /> Upcoming schedule</h2>
            <Link href="/dashboard/calendar" className="text-xs font-semibold underline" style={{ color: "var(--primary)" }}>Open calendar</Link>
          </div>
          {data.upcoming.length === 0 ? (
            <EmptyState icon={<CalendarClock size={22} />} title="Nothing scheduled" description="Schedule a post and it will show here with its destinations." action={<Link href="/dashboard/create" className="btn btn-secondary btn-sm">Schedule a post</Link>} />
          ) : (
            <ul className="space-y-3">
              {data.upcoming.slice(0, 5).map((p: any) => (
                <li key={p.id} className="flex items-start gap-3 rounded-xl border p-3" style={{ borderColor: "var(--border)" }}>
                  <div className="flex -space-x-1.5 shrink-0">
                    {p.destinations.slice(0, 3).map((d: any, i: number) => (
                      <span key={d.id} className="ring-2 rounded-lg" style={{ boxShadow: "0 0 0 2px var(--bg)", zIndex: 3 - i }}>
                        <PlatformBadge platform={d.platform as PlatformId} size={28} iconSize={13} rounded="rounded-lg" />
                      </span>
                    ))}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium truncate">{p.title || p.base_caption.slice(0, 70) || "Untitled post"}</p>
                    <p className="text-xs mt-0.5" style={{ color: "var(--muted)" }}>
                      {p.destinations.find((d: any) => d.scheduled_for)?.scheduled_for ? new Date(p.destinations.find((d: any) => d.scheduled_for).scheduled_for).toLocaleString() : p.scheduled_for ? new Date(p.scheduled_for).toLocaleString() : "Pending"} · {p.destinations.length} destination{p.destinations.length === 1 ? "" : "s"}
                    </p>
                  </div>
                  <Link href={`/dashboard/create?postId=${p.id}`} className="btn btn-ghost btn-sm">Edit</Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* activity */}
        <section className="card p-5 sm:p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-[family-name:var(--font-display)] font-semibold inline-flex items-center gap-2"><Activity size={17} style={{ color: "var(--primary-2)" }} /> Recent activity</h2>
            <Link href="/dashboard/analytics" className="text-xs font-semibold underline" style={{ color: "var(--primary)" }}>View analytics</Link>
          </div>
          {activity.length === 0 ? (
            <EmptyState icon={<Activity size={22} />} title="No activity yet" description="Actions like saving drafts, connecting accounts and publishing will appear here." />
          ) : (
            <ul className="space-y-2.5">
              {activity.slice(0, 8).map((a) => (
                <li key={a.id} className="flex items-start gap-3 text-sm">
                  <span className="w-1.5 h-1.5 rounded-full mt-1.5 shrink-0" style={{ background: a.action.includes("failed") || a.action.includes("deleted") ? "var(--danger)" : "var(--primary)" }} />
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">{humanizeAction(a.action)}</p>
                    <p className="text-xs" style={{ color: "var(--subtle)" }}>{new Date(a.created_at).toLocaleString()}{a.user_email ? ` · ${a.user_email}` : ""}</p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {data.recent.length > 0 && (
        <section className="card p-5 sm:p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-[family-name:var(--font-display)] font-semibold inline-flex items-center gap-2"><TrendingUp size={17} style={{ color: "var(--primary)" }} /> Latest posts</h2>
            <Link href="/dashboard/drafts" className="text-xs font-semibold underline" style={{ color: "var(--primary)" }}>View all</Link>
          </div>
          <div className="overflow-x-auto scrollbar-thin -mx-2 px-2">
            <table className="w-full text-sm min-w-[560px]">
              <thead>
                <tr className="text-left text-xs uppercase tracking-wider" style={{ color: "var(--subtle)" }}>
                  <th className="py-2 pr-4 font-semibold">Post</th>
                  <th className="py-2 pr-4 font-semibold">Status</th>
                  <th className="py-2 pr-4 font-semibold">Destinations</th>
                  <th className="py-2 font-semibold text-right">Updated</th>
                </tr>
              </thead>
              <tbody>
                {data.recent.map((p: any) => (
                  <tr key={p.id} style={{ borderTop: "1px solid var(--border)" }}>
                    <td className="py-3 pr-4 max-w-[260px]">
                      <Link href={`/dashboard/create?postId=${p.id}`} className="font-medium hover:underline truncate block">{p.title || p.base_caption.slice(0, 48) || "Untitled post"}</Link>
                    </td>
                    <td className="py-3 pr-4"><StatusBadge status={p.status} /></td>
                    <td className="py-3 pr-4">
                      <div className="flex -space-x-1">
                        {p.destinations.slice(0, 4).map((d: any) => (
                          <span key={d.id} style={{ boxShadow: "0 0 0 2px var(--bg)", borderRadius: 8 }}>
                            <PlatformBadge platform={d.platform as PlatformId} size={24} iconSize={11} rounded="rounded-md" />
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className="py-3 text-right text-xs" style={{ color: "var(--muted)" }}>{new Date(p.updated_at).toLocaleDateString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
      {data.failedDestinations.length === 0 && stats.totalPosts === 0 && (
        <p className="text-xs text-center inline-flex items-center gap-1.5 w-full justify-center" style={{ color: "var(--subtle)" }}>
          <CircleAlert size={12} /> This workspace is new. Connect an account and create your first post to see real data here.
        </p>
      )}
    </div>
  );
}
