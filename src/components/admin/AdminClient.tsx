"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Users, CreditCard, SlidersHorizontal, Plug, AlertTriangle, BarChart3, Megaphone, Search, RefreshCw, Trash2, ShieldCheck, CheckCircle2, Mail, Save, Plus, ExternalLink, X, UserCog,
} from "lucide-react";
import { Alert, Spinner, StatusBadge, PageLoader, ConfirmButton, EmptyState, ProgressBar } from "@/components/ui";
import { PlatformBadge } from "@/components/PlatformIcon";
import type { PlatformId } from "@/lib/platforms";
import type { PlanLimits } from "@/lib/defaults";

type Tab = "overview" | "users" | "subscriptions" | "plans" | "platforms" | "errors" | "usage" | "announcements";

const TABS: { id: Tab; label: string; icon: any }[] = [
  { id: "overview", label: "Overview", icon: BarChart3 },
  { id: "users", label: "Users", icon: Users },
  { id: "subscriptions", label: "Subscriptions", icon: CreditCard },
  { id: "plans", label: "Plan limits", icon: SlidersHorizontal },
  { id: "platforms", label: "Integrations", icon: Plug },
  { id: "errors", label: "Publishing errors", icon: AlertTriangle },
  { id: "usage", label: "Usage", icon: BarChart3 },
  { id: "announcements", label: "Announcements", icon: Megaphone },
];

export function AdminClient({ adminUserId }: { adminUserId: string }) {
  const [tab, setTab] = useState<Tab>("overview");

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-[family-name:var(--font-display)] text-2xl sm:text-3xl font-bold tracking-tight">Administration</h1>
        <p className="mt-1 text-sm" style={{ color: "var(--muted)" }}>Users, subscriptions, plan limits, integrations, publishing errors, usage and announcements. Access is checked on the server for every admin API call.</p>
      </div>
      <div className="-mx-1 px-1 overflow-x-auto scrollbar-thin">
        <div className="flex gap-1.5 w-max pb-1" role="tablist" aria-label="Admin sections">
          {TABS.map((t) => (
            <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)} className={`chip ${tab === t.id ? "chip-active" : ""}`}>
              <t.icon size={13} /> {t.label}
            </button>
          ))}
        </div>
      </div>
      {tab === "overview" && <OverviewTab setTab={setTab} />}
      {tab === "users" && <UsersTab adminUserId={adminUserId} mode="all" />}
      {tab === "subscriptions" && <SubscriptionsTab />}
      {tab === "plans" && <PlansTab />}
      {tab === "platforms" && <PlatformsTab />}
      {tab === "errors" && <ErrorsTab />}
      {tab === "usage" && <UsageTab />}
      {tab === "announcements" && <AnnouncementsTab />}
    </div>
  );
}

function useAdminFetch<T>(path: string) {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(path);
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error ?? "Request failed.");
      setData(json);
      setError(null);
    } catch (e: any) {
      setError(e?.message ?? "Request failed.");
    } finally {
      setLoading(false);
    }
  }, [path]);
  useEffect(() => {
    load();
  }, [load]);
  return { data, loading, error, reload: load, setData };
}

function StatCard({ label, value, icon: Icon, tone }: { label: string; value: string | number; icon: any; tone?: string }) {
  return (
    <div className="card p-4">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium" style={{ color: "var(--muted)" }}>{label}</span>
        <Icon size={15} style={{ color: tone ?? "var(--primary)" }} />
      </div>
      <p className="mt-1.5 font-[family-name:var(--font-display)] text-2xl font-bold">{value}</p>
    </div>
  );
}

/* ------------------------------- overview ------------------------------- */
function OverviewTab({ setTab }: { setTab: (t: Tab) => void }) {
  const { data, loading, error, reload } = useAdminFetch<any>("/api/admin/users");
  const [platforms, setPlatforms] = useState<any[] | null>(null);
  useEffect(() => {
    fetch("/api/admin/platforms").then((r) => r.json()).then((d) => setPlatforms(d.integrations ?? [])).catch(() => {});
  }, []);
  if (loading) return <PageLoader label="Loading admin overview" />;
  if (error || !data) return <Alert kind="error">{error ?? "Unavailable"}</Alert>;
  const s = data.stats;
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <StatCard label="Registered users" value={s.totalUsers} icon={Users} />
        <StatCard label="Verified emails" value={s.verifiedUsers} icon={Mail} tone="var(--success)" />
        <StatCard label="Workspaces" value={s.workspaces} icon={SlidersHorizontal} />
        <StatCard label="Pro workspaces" value={s.proWorkspaces} icon={CreditCard} tone="var(--primary-2)" />
        <StatCard label="Posts" value={s.posts} icon={BarChart3} />
        <StatCard label="Published destinations" value={s.published} icon={CheckCircle2} tone="var(--success)" />
        <StatCard label="Failed destinations" value={s.failed} icon={AlertTriangle} tone="var(--danger)" />
        <StatCard label="Active Pro subscriptions" value={s.activeSubscriptions} icon={CreditCard} tone="var(--primary-2)" />
      </div>
      <div className="grid lg:grid-cols-2 gap-4">
        <section className="card p-5">
          <div className="flex items-center justify-between mb-3">
            <h2 className="font-semibold">Integration readiness</h2>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setTab("platforms")}>Details</button>
          </div>
          {!platforms ? <div className="py-4 flex justify-center"><Spinner /></div> : (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {platforms.map((p: any) => (
                <div key={p.platform} className="flex items-center gap-2 rounded-lg border p-2 text-xs" style={{ borderColor: "var(--border)" }}>
                  <PlatformBadge platform={p.platform as PlatformId} size={24} iconSize={11} rounded="rounded-md" />
                  <span className="truncate flex-1">{p.name}</span>
                  <span className={`w-2 h-2 rounded-full shrink-0`} style={{ background: p.configured ? "var(--success)" : "var(--warning)" }} title={p.configured ? "Ready" : `Missing: ${p.missing.join(", ")}`} />
                </div>
              ))}
            </div>
          )}
          <p className="mt-3 text-xs" style={{ color: "var(--subtle)" }}>Green = server credentials configured and ready for OAuth/credential login. Amber = setup required.</p>
        </section>
        <section className="card p-5">
          <h2 className="font-semibold mb-3">Shortcuts</h2>
          <div className="flex flex-wrap gap-2">
            {TABS.filter((t) => t.id !== "overview").map((t) => (
              <button key={t.id} type="button" className="btn btn-secondary btn-sm" onClick={() => setTab(t.id)}><t.icon size={13} /> {t.label}</button>
            ))}
            <button type="button" className="btn btn-ghost btn-sm" onClick={reload}><RefreshCw size={13} /> Reload stats</button>
          </div>
        </section>
      </div>
    </div>
  );
}

/* ------------------------------- users ------------------------------- */
function UsersTab({ adminUserId, mode }: { adminUserId: string; mode: "all" }) {
  const [q, setQ] = useState("");
  const [data, setData] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ kind: "success" | "error"; text: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/admin/users${q.trim() ? `?q=${encodeURIComponent(q.trim())}` : ""}`);
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error ?? "Could not load users.");
      setData(json);
      setError(null);
    } catch (e: any) {
      setError(e?.message ?? "Could not load users.");
    } finally {
      setLoading(false);
    }
  }, [q]);

  useEffect(() => {
    const t = setTimeout(load, q ? 250 : 0);
    return () => clearTimeout(t);
  }, [load, q]);

  async function patch(userId: string, body: Record<string, unknown>, okText: string) {
    setBusy(userId);
    setNotice(null);
    try {
      const res = await fetch(`/api/admin/users/${userId}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) setNotice({ kind: "error", text: json.error ?? "Update failed." });
      else {
        setNotice({ kind: "success", text: json.message ?? okText });
        await load();
      }
    } catch {
      setNotice({ kind: "error", text: "Network error." });
    } finally {
      setBusy(null);
    }
  }

  async function remove(userId: string) {
    setBusy(userId);
    setNotice(null);
    try {
      const res = await fetch(`/api/admin/users/${userId}`, { method: "DELETE" });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) setNotice({ kind: "error", text: json.error ?? "Delete failed." });
      else {
        setNotice({ kind: "success", text: json.message ?? "User deleted." });
        await load();
      }
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2" style={{ color: "var(--subtle)" }} />
          <input className="input !pl-9 !py-2 w-64" placeholder="Search by email or name…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search users" />
        </div>
        <button type="button" className="btn btn-secondary btn-sm" onClick={load}><RefreshCw size={13} /> Refresh</button>
      </div>
      {notice && <Alert kind={notice.kind} onClose={() => setNotice(null)}>{notice.text}</Alert>}
      {error && <Alert kind="error">{error}</Alert>}
      {loading && !data ? <PageLoader label="Loading users" /> : !data ? null : (
        <div className="card overflow-x-auto scrollbar-thin">
          <table className="w-full text-sm min-w-[1040px]">
            <thead>
              <tr className="text-left text-xs uppercase tracking-wider" style={{ color: "var(--subtle)", background: "var(--surface-2)" }}>
                <th className="px-4 py-3 font-semibold">User</th>
                <th className="px-4 py-3 font-semibold">Verification</th>
                <th className="px-4 py-3 font-semibold">Terms &amp; privacy accepted</th>
                <th className="px-4 py-3 font-semibold">Role</th>
                <th className="px-4 py-3 font-semibold">Workspace / plan</th>
                <th className="px-4 py-3 font-semibold">Activity</th>
                <th className="px-4 py-3 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {data.users.map((u: any) => (
                <tr key={u.id} style={{ borderTop: "1px solid var(--border)" }}>
                  <td className="px-4 py-3">
                    <p className="font-medium">{u.full_name || "—"}{u.id === adminUserId && <span className="badge badge-violet ml-2">You</span>}</p>
                    <p className="text-xs" style={{ color: "var(--muted)" }}>{u.email}</p>
                    <p className="text-[11px]" style={{ color: "var(--subtle)" }}>Joined {new Date(u.created_at).toLocaleDateString()}</p>
                  </td>
                  <td className="px-4 py-3">
                    {u.email_verified_at ? <StatusBadge status="succeeded" label="Verified" /> : (
                      <div className="space-y-1.5">
                        <span className="badge badge-amber">Unverified</span>
                        <button type="button" className="btn btn-secondary btn-sm block" disabled={busy === u.id} onClick={() => patch(u.id, { verifyEmail: true }, "Email marked verified.")}>Mark verified</button>
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-3 text-xs" style={{ color: "var(--muted)" }}>
                    {u.terms_accepted_at ? new Date(u.terms_accepted_at).toLocaleString() : <span style={{ color: "var(--subtle)" }}>Not recorded</span>}
                  </td>
                  <td className="px-4 py-3"><StatusBadge status={u.role === "admin" ? "pro" : "free"} label={u.role === "admin" ? "Admin" : "User"} /></td>
                  <td className="px-4 py-3">
                    <p className="text-xs">{u.workspace_name ?? "—"} <span className="text-[11px]" style={{ color: "var(--subtle)" }}>({u.workspace_count})</span></p>
                    <div className="mt-1 flex items-center gap-1.5">
                      <select
                        className="input !py-1 !px-2 !text-xs w-auto"
                        value={u.plan ?? "free"}
                        disabled={busy === u.id}
                        aria-label={`Plan for ${u.email}`}
                        onChange={(e) => patch(u.id, { plan: e.target.value }, `Plan set to ${e.target.value}.`)}
                      >
                        <option value="free">Free</option>
                        <option value="pro">Pro</option>
                      </select>
                      {u.subscription_status && <StatusBadge status={u.subscription_status} />}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-xs" style={{ color: "var(--muted)" }}>
                    <p>{u.post_count} post{u.post_count === 1 ? "" : "s"}</p>
                    <p>Last login: {u.last_login_at ? new Date(u.last_login_at).toLocaleDateString() : "never"}</p>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex flex-col items-end gap-1.5">
                      {u.role === "admin" ? (
                        <button type="button" className="btn btn-secondary btn-sm" disabled={busy === u.id || u.id === adminUserId} onClick={() => patch(u.id, { role: "user" }, "Admin role removed.")}><UserCog size={12} /> Make user</button>
                      ) : (
                        <button type="button" className="btn btn-secondary btn-sm" disabled={busy === u.id} onClick={() => patch(u.id, { role: "admin" }, "Admin role granted.")}><ShieldCheck size={12} /> Make admin</button>
                      )}
                      <ConfirmButton className="btn btn-ghost btn-sm !text-[color:var(--danger)]" title={`Delete ${u.email}?`} description="The user, their workspaces and all related data are removed permanently." onConfirm={() => remove(u.id)} disabled={busy === u.id || u.id === adminUserId}>
                        <Trash2 size={12} /> Delete
                      </ConfirmButton>
                    </div>
                  </td>
                </tr>
              ))}
              {data.users.length === 0 && (
                <tr><td colSpan={7} className="px-4 py-8 text-center text-sm" style={{ color: "var(--muted)" }}>No users match your search.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

/* ------------------------------- subscriptions ------------------------------- */
function SubscriptionsTab() {
  const { data, loading, error } = useAdminFetch<any>("/api/admin/users");
  if (loading) return <PageLoader label="Loading subscriptions" />;
  if (error || !data) return <Alert kind="error">{error ?? "Unavailable"}</Alert>;
  const rows = data.users.filter((u: any) => u.plan === "pro" || (u.subscription_status && u.subscription_status !== "active"));
  return (
    <div className="card overflow-x-auto scrollbar-thin">
      <table className="w-full text-sm min-w-[720px]">
        <thead>
          <tr className="text-left text-xs uppercase tracking-wider" style={{ color: "var(--subtle)", background: "var(--surface-2)" }}>
            <th className="px-4 py-3 font-semibold">User</th>
            <th className="px-4 py-3 font-semibold">Workspace</th>
            <th className="px-4 py-3 font-semibold">Plan</th>
            <th className="px-4 py-3 font-semibold">Subscription status</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((u: any) => (
            <tr key={u.id} style={{ borderTop: "1px solid var(--border)" }}>
              <td className="px-4 py-3"><p className="font-medium">{u.full_name || "—"}</p><p className="text-xs" style={{ color: "var(--muted)" }}>{u.email}</p></td>
              <td className="px-4 py-3">{u.workspace_name ?? "—"}</td>
              <td className="px-4 py-3"><StatusBadge status={u.plan ?? "free"} /></td>
              <td className="px-4 py-3">{u.subscription_status ? <StatusBadge status={u.subscription_status} /> : "—"}</td>
            </tr>
          ))}
          {rows.length === 0 && <tr><td colSpan={4} className="px-4 py-8 text-center text-sm" style={{ color: "var(--muted)" }}>No paid or past-due subscriptions yet. Stripe subscriptions appear here after checkout and webhook sync.</td></tr>}
        </tbody>
      </table>
    </div>
  );
}

/* ------------------------------- plans ------------------------------- */
function PlanForm({ plan, onSaved }: { plan: PlanLimits; onSaved: (plans: any, message: string) => void }) {
  const [form, setForm] = useState<PlanLimits>(plan);
  const [features, setFeatures] = useState(plan.features.join("\n"));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setForm(plan);
    setFeatures(plan.features.join("\n"));
  }, [plan]);

  const num = (key: keyof PlanLimits) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [key]: Number(e.target.value) } as PlanLimits);
  const bool = (key: keyof PlanLimits) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [key]: e.target.checked } as PlanLimits);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const payload = { ...form, features: features.split("\n").map((f) => f.trim()).filter(Boolean) };
      const res = await fetch("/api/admin/plans", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) setError(json.error ?? "Plan could not be saved.");
      else onSaved(json.plans, json.message);
    } catch {
      setError("Network error.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={save} className="card p-5 space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="font-[family-name:var(--font-display)] text-lg font-semibold">{plan.name} plan</h2>
        <StatusBadge status={plan.key} />
      </div>
      {error && <Alert kind="error">{error}</Alert>}
      <div className="grid sm:grid-cols-2 gap-3">
        <div><label className="label" htmlFor={`${plan.key}-name`}>Display name</label><input id={`${plan.key}-name`} className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required /></div>
        <div><label className="label" htmlFor={`${plan.key}-tagline`}>Tagline</label><input id={`${plan.key}-tagline`} className="input" value={form.tagline} onChange={(e) => setForm({ ...form, tagline: e.target.value })} /></div>
        <div><label className="label" htmlFor={`${plan.key}-pm`}>Price monthly (USD, display)</label><input id={`${plan.key}-pm`} className="input" type="number" min={0} step="1" value={form.priceMonthly} onChange={num("priceMonthly")} /></div>
        <div><label className="label" htmlFor={`${plan.key}-py`}>Price yearly (USD, display)</label><input id={`${plan.key}-py`} className="input" type="number" min={0} step="1" value={form.priceYearly} onChange={num("priceYearly")} /></div>
        <div><label className="label" htmlFor={`${plan.key}-ws`}>Max workspaces</label><input id={`${plan.key}-ws`} className="input" type="number" min={1} value={form.maxWorkspaces} onChange={num("maxWorkspaces")} /></div>
        <div><label className="label" htmlFor={`${plan.key}-soc`}>Max connected profiles</label><input id={`${plan.key}-soc`} className="input" type="number" min={1} value={form.maxSocialAccounts} onChange={num("maxSocialAccounts")} /></div>
        <div><label className="label" htmlFor={`${plan.key}-pub`}>Publishing actions / month</label><input id={`${plan.key}-pub`} className="input" type="number" min={0} value={form.maxPublishesPerMonth} onChange={num("maxPublishesPerMonth")} /></div>
        <div><label className="label" htmlFor={`${plan.key}-mp`}>Media files per post</label><input id={`${plan.key}-mp`} className="input" type="number" min={0} value={form.maxMediaPerPost} onChange={num("maxMediaPerPost")} /></div>
        <div><label className="label" htmlFor={`${plan.key}-mb`}>Max upload size (MB)</label><input id={`${plan.key}-mb`} className="input" type="number" min={1} value={form.maxUploadMb} onChange={num("maxUploadMb")} /></div>
        <div><label className="label" htmlFor={`${plan.key}-ai`}>AI generations / month</label><input id={`${plan.key}-ai`} className="input" type="number" min={0} value={form.aiGenerationsPerMonth} onChange={num("aiGenerationsPerMonth")} /></div>
        <div><label className="label" htmlFor={`${plan.key}-clips`}>Video clips / month</label><input id={`${plan.key}-clips`} className="input" type="number" min={0} value={form.clipsPerMonth ?? 0} onChange={num("clipsPerMonth")} /></div>
      </div>
      <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
        <label className="flex items-center gap-2"><input type="checkbox" className="accent-[color:var(--primary)]" checked={form.aiAssistant} onChange={bool("aiAssistant")} /> AI assistant</label>
        <label className="flex items-center gap-2"><input type="checkbox" className="accent-[color:var(--primary)]" checked={form.videoClipper ?? false} onChange={bool("videoClipper")} /> Video clipper</label>
        <label className="flex items-center gap-2"><input type="checkbox" className="accent-[color:var(--primary)]" checked={form.advancedScheduling} onChange={bool("advancedScheduling")} /> Advanced scheduling</label>
        <label className="flex items-center gap-2"><input type="checkbox" className="accent-[color:var(--primary)]" checked={form.advancedAnalytics} onChange={bool("advancedAnalytics")} /> Advanced analytics</label>
        <label className="flex items-center gap-2"><input type="checkbox" className="accent-[color:var(--primary)]" checked={form.prioritySupport} onChange={bool("prioritySupport")} /> Priority support</label>
      </div>
      <div>
        <label className="label" htmlFor={`${plan.key}-features`}>Marketing feature list (one per line)</label>
        <textarea id={`${plan.key}-features`} className="input !min-h-[130px] text-sm" value={features} onChange={(e) => setFeatures(e.target.value)} />
      </div>
      <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? <Spinner /> : <Save size={15} />} Save {plan.name} limits</button>
      <p className="text-xs" style={{ color: "var(--subtle)" }}>Changes apply immediately to limits, quota checks and the public pricing page. No code deploy is needed.</p>
    </form>
  );
}

function PlansTab() {
  const { data, loading, error, reload } = useAdminFetch<any>("/api/admin/plans");
  const [notice, setNotice] = useState<{ kind: "success" | "error"; text: string } | null>(null);
  if (loading) return <PageLoader label="Loading plans" />;
  if (error || !data) return <Alert kind="error">{error ?? "Unavailable"}</Alert>;
  return (
    <div className="space-y-4">
      {notice && <Alert kind={notice.kind} onClose={() => setNotice(null)}>{notice.text}</Alert>}
      <div className="grid xl:grid-cols-2 gap-4 items-start">
        <PlanForm plan={data.plans.free} onSaved={(_p, msg) => { setNotice({ kind: "success", text: msg }); reload(); }} />
        <PlanForm plan={data.plans.pro} onSaved={(_p, msg) => { setNotice({ kind: "success", text: msg }); reload(); }} />
      </div>
    </div>
  );
}

/* ------------------------------- platforms ------------------------------- */
function PlatformsTab() {
  const { data, loading, error, reload } = useAdminFetch<any>("/api/admin/platforms");
  if (loading) return <PageLoader label="Loading integrations" />;
  if (error || !data) return <Alert kind="error">{error ?? "Unavailable"}</Alert>;
  return (
    <div className="space-y-4">
      <div className="flex justify-end"><button type="button" className="btn btn-secondary btn-sm" onClick={reload}><RefreshCw size={13} /> Refresh</button></div>
      <div className="grid md:grid-cols-2 gap-3">
        {data.integrations.map((i: any) => (
          <div key={i.platform} className="card p-4">
            <div className="flex items-center gap-3">
              <PlatformBadge platform={i.platform as PlatformId} size={38} iconSize={17} />
              <div className="min-w-0 flex-1">
                <p className="font-semibold">{i.name}</p>
                <p className="text-xs" style={{ color: "var(--muted)" }}>{i.connectionMethod === "oauth" ? "OAuth 2.0" : "Credential login"} · {i.description}</p>
              </div>
              <StatusBadge status={i.status} label={i.status === "ready" ? "Ready" : "Setup required"} />
            </div>
            {!i.configured && (
              <div className="mt-3 rounded-lg border p-2.5 text-xs" style={{ borderColor: "color-mix(in srgb, var(--warning) 30%, transparent)", background: "color-mix(in srgb, var(--warning) 7%, transparent)" }}>
                <span style={{ color: "var(--muted)" }}>Missing env: </span><span className="mono" style={{ color: "var(--fg)" }}>{i.missing.join(", ")}</span>
              </div>
            )}
            <div className="mt-3 flex flex-wrap gap-2 text-xs">
              <span className="badge badge-green">{i.accounts.connected} connected</span>
              {i.accounts.needs_reauth > 0 && <span className="badge badge-amber">{i.accounts.needs_reauth} need reconnect</span>}
              {i.accounts.error > 0 && <span className="badge badge-red">{i.accounts.error} error</span>}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ------------------------------- errors ------------------------------- */
function ErrorsTab() {
  const { data, loading, error, reload } = useAdminFetch<any>("/api/admin/errors");
  if (loading) return <PageLoader label="Loading publishing errors" />;
  if (error || !data) return <Alert kind="error">{error ?? "Unavailable"}</Alert>;
  return (
    <div className="space-y-5">
      <div className="flex justify-end"><button type="button" className="btn btn-secondary btn-sm" onClick={reload}><RefreshCw size={13} /> Refresh</button></div>
      <section>
        <h2 className="font-semibold mb-2">Failed destinations ({data.failedDestinations.length})</h2>
        {data.failedDestinations.length === 0 ? <div className="card"><EmptyState title="No failed destinations" description="Nothing is currently in the failed state across all workspaces." /></div> : (
          <div className="card overflow-x-auto scrollbar-thin">
            <table className="w-full text-sm min-w-[820px]">
              <thead><tr className="text-left text-xs uppercase tracking-wider" style={{ color: "var(--subtle)", background: "var(--surface-2)" }}>
                <th className="px-4 py-3 font-semibold">Workspace</th><th className="px-4 py-3 font-semibold">Account</th><th className="px-4 py-3 font-semibold">Error</th><th className="px-4 py-3 font-semibold">Attempts</th><th className="px-4 py-3 font-semibold">When</th>
              </tr></thead>
              <tbody>
                {data.failedDestinations.map((d: any) => (
                  <tr key={d.id} style={{ borderTop: "1px solid var(--border)" }}>
                    <td className="px-4 py-3">{d.workspace_name ?? "—"}</td>
                    <td className="px-4 py-3"><div className="flex items-center gap-2"><PlatformBadge platform={d.platform as PlatformId} size={24} iconSize={11} rounded="rounded-md" /><span>{d.account_name ?? d.platformName}</span></div></td>
                    <td className="px-4 py-3 max-w-[340px]"><p className="text-xs break-words" style={{ color: "var(--danger)" }}>{d.error_message ?? "No message"}</p>{d.error_code && <span className="badge mt-1">{d.error_code}</span>}</td>
                    <td className="px-4 py-3">{d.attempt_count}</td>
                    <td className="px-4 py-3 text-xs" style={{ color: "var(--muted)" }}>{new Date(d.updated_at).toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <section>
        <h2 className="font-semibold mb-2">Recent failed attempts</h2>
        {data.attempts.length === 0 ? <div className="card"><EmptyState title="No failed attempts logged" description="Attempts appear here as soon as a platform rejects a publish." /></div> : (
          <div className="card overflow-x-auto scrollbar-thin">
            <table className="w-full text-sm min-w-[760px]">
              <thead><tr className="text-left text-xs uppercase tracking-wider" style={{ color: "var(--subtle)", background: "var(--surface-2)" }}>
                <th className="px-4 py-3 font-semibold">When</th><th className="px-4 py-3 font-semibold">Workspace</th><th className="px-4 py-3 font-semibold">Platform</th><th className="px-4 py-3 font-semibold">Attempt</th><th className="px-4 py-3 font-semibold">Error</th>
              </tr></thead>
              <tbody>
                {data.attempts.map((a: any) => (
                  <tr key={a.id} style={{ borderTop: "1px solid var(--border)" }}>
                    <td className="px-4 py-3 text-xs" style={{ color: "var(--muted)" }}>{new Date(a.started_at).toLocaleString()}</td>
                    <td className="px-4 py-3">{a.workspace_name ?? "—"}</td>
                    <td className="px-4 py-3">{a.platformName ?? "—"}</td>
                    <td className="px-4 py-3">#{a.attempt_number}</td>
                    <td className="px-4 py-3 max-w-[360px]"><p className="text-xs break-words" style={{ color: "var(--danger)" }}>{a.error_message ?? "—"}</p></td>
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

/* ------------------------------- usage ------------------------------- */
function UsageTab() {
  const { data, loading, error, reload } = useAdminFetch<any>("/api/admin/usage");
  if (loading) return <PageLoader label="Loading usage" />;
  if (error || !data) return <Alert kind="error">{error ?? "Unavailable"}</Alert>;
  const t = data.totals;
  return (
    <div className="space-y-5">
      <div className="flex justify-end"><button type="button" className="btn btn-secondary btn-sm" onClick={reload}><RefreshCw size={13} /> Refresh</button></div>
      <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
        <StatCard label="Workspaces" value={t.workspaces} icon={SlidersHorizontal} />
        <StatCard label="Connected accounts" value={t.accountsConnected} icon={Plug} />
        <StatCard label="Jobs waiting / running" value={t.jobsPending} icon={RefreshCw} />
        <StatCard label="Failed attempts this month" value={t.failedThisMonth} icon={AlertTriangle} tone="var(--danger)" />
        <StatCard label="AI generations this month" value={t.aiGenerationsThisMonth} icon={ShieldCheck} />
        <StatCard label="Uploads this month" value={t.uploadsThisMonth} icon={BarChart3} />
      </div>
      <section>
        <h2 className="font-semibold mb-2">Event totals this month</h2>
        <div className="card p-4 space-y-3">
          {data.usage.length === 0 && <p className="text-sm" style={{ color: "var(--muted)" }}>No usage events recorded this month yet.</p>}
          {data.usage.map((u: any) => (
            <div key={u.event_type} className="flex items-center gap-3 text-sm">
              <span className="w-36 shrink-0 capitalize">{u.event_type.replace(/_/g, " ")}</span>
              <div className="flex-1"><ProgressBar value={Number(u.quantity)} max={Math.max(...data.usage.map((x: any) => Number(x.quantity)), 1)} /></div>
              <span className="w-24 text-right font-semibold">{Number(u.quantity)}</span>
            </div>
          ))}
        </div>
      </section>
      <section>
        <h2 className="font-semibold mb-2">Busiest workspaces this month</h2>
        <div className="card overflow-x-auto scrollbar-thin">
          <table className="w-full text-sm min-w-[720px]">
            <thead><tr className="text-left text-xs uppercase tracking-wider" style={{ color: "var(--subtle)", background: "var(--surface-2)" }}>
              <th className="px-4 py-3 font-semibold">Workspace</th><th className="px-4 py-3 font-semibold">Owner</th><th className="px-4 py-3 font-semibold">Plan</th><th className="px-4 py-3 font-semibold">Published this month</th><th className="px-4 py-3 font-semibold">Profiles</th><th className="px-4 py-3 font-semibold">Posts</th>
            </tr></thead>
            <tbody>
              {data.byWorkspace.map((w: any) => (
                <tr key={w.id} style={{ borderTop: "1px solid var(--border)" }}>
                  <td className="px-4 py-3 font-medium">{w.name}</td>
                  <td className="px-4 py-3 text-xs" style={{ color: "var(--muted)" }}>{w.owner_email}</td>
                  <td className="px-4 py-3"><StatusBadge status={w.plan} /></td>
                  <td className="px-4 py-3">{w.published_this_month}</td>
                  <td className="px-4 py-3">{w.social_accounts}</td>
                  <td className="px-4 py-3">{w.posts}</td>
                </tr>
              ))}
              {data.byWorkspace.length === 0 && <tr><td colSpan={6} className="px-4 py-8 text-center text-sm" style={{ color: "var(--muted)" }}>No workspaces yet.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
      <section>
        <h2 className="font-semibold mb-2">Contact messages ({data.contactMessages.length})</h2>
        {data.contactMessages.length === 0 ? <div className="card"><EmptyState title="No contact messages" description="Messages from the public contact form appear here." /></div> : (
          <div className="space-y-2.5">
            {data.contactMessages.map((m: any) => (
              <div key={m.id} className="card p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-semibold text-sm">{m.subject}</p>
                  <span className="text-xs" style={{ color: "var(--subtle)" }}>{new Date(m.created_at).toLocaleString()}</span>
                </div>
                <p className="text-xs mt-0.5" style={{ color: "var(--muted)" }}>{m.name} · {m.email}</p>
                <p className="mt-2 text-sm whitespace-pre-wrap leading-relaxed">{m.message}</p>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

/* ------------------------------- announcements ------------------------------- */
function AnnouncementsTab() {
  const { data, loading, error, reload } = useAdminFetch<any>("/api/admin/announcements");
  const [form, setForm] = useState({ title: "", body: "", level: "info", isPublished: true });
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ kind: "success" | "error"; text: string } | null>(null);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch("/api/admin/announcements", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(form) });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) setNotice({ kind: "error", text: json.error ?? "Could not create announcement." });
      else {
        setNotice({ kind: "success", text: json.message ?? "Announcement created." });
        setForm({ title: "", body: "", level: "info", isPublished: true });
        await reload();
      }
    } finally {
      setBusy(false);
    }
  }

  async function toggle(a: any) {
    setNotice(null);
    const res = await fetch("/api/admin/announcements", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: a.id, isPublished: !a.is_published }) });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) setNotice({ kind: "error", text: json.error ?? "Update failed." });
    else await reload();
  }

  async function remove(id: string) {
    setNotice(null);
    const res = await fetch(`/api/admin/announcements?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) setNotice({ kind: "error", text: json.error ?? "Delete failed." });
    else await reload();
  }

  return (
    <div className="grid lg:grid-cols-[380px_1fr] gap-5 items-start">
      <form onSubmit={create} className="card p-5 space-y-3.5">
        <h2 className="font-[family-name:var(--font-display)] font-semibold inline-flex items-center gap-2"><Megaphone size={16} style={{ color: "var(--primary)" }} /> New announcement</h2>
        {notice && <Alert kind={notice.kind} onClose={() => setNotice(null)}>{notice.text}</Alert>}
        <div><label className="label" htmlFor="ann-title">Title</label><input id="ann-title" className="input" required minLength={2} maxLength={120} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="Maintenance window" /></div>
        <div><label className="label" htmlFor="ann-body">Message</label><textarea id="ann-body" className="input" required minLength={2} maxLength={600} value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} placeholder="Shown on the homepage and in every dashboard until dismissed." /></div>
        <div>
          <label className="label" htmlFor="ann-level">Style</label>
          <select id="ann-level" className="input" value={form.level} onChange={(e) => setForm({ ...form, level: e.target.value })}>
            <option value="info">Info (blue)</option><option value="success">Success (green)</option><option value="warning">Warning (amber)</option>
          </select>
        </div>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="accent-[color:var(--primary)]" checked={form.isPublished} onChange={(e) => setForm({ ...form, isPublished: e.target.checked })} /> Publish immediately</label>
        <button type="submit" className="btn btn-primary w-full" disabled={busy}>{busy ? <Spinner /> : <Plus size={15} />} Create announcement</button>
        <p className="text-xs" style={{ color: "var(--subtle)" }}>Only the most recent published announcement is shown.</p>
      </form>
      <div className="space-y-3">
        {loading ? <PageLoader label="Loading announcements" /> : error ? <Alert kind="error">{error}</Alert> : !data ? null : data.announcements.length === 0 ? (
          <div className="card"><EmptyState icon={<Megaphone size={22} />} title="No announcements" description="Create one to show a banner on the homepage and in dashboards." /></div>
        ) : (
          data.announcements.map((a: any) => (
            <div key={a.id} className="card p-4">
              <div className="flex flex-wrap items-center gap-2">
                <p className="font-semibold">{a.title}</p>
                <StatusBadge status={a.is_published ? "succeeded" : "draft"} label={a.is_published ? "Published" : "Hidden"} />
                <span className={`badge ${a.level === "warning" ? "badge-amber" : a.level === "success" ? "badge-green" : "badge-blue"}`}>{a.level}</span>
                <span className="ml-auto text-xs" style={{ color: "var(--subtle)" }}>{new Date(a.created_at).toLocaleString()}</span>
              </div>
              <p className="mt-2 text-sm" style={{ color: "var(--muted)" }}>{a.body}</p>
              <div className="mt-3 flex gap-2">
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => toggle(a)}>{a.is_published ? <X size={13} /> : <CheckCircle2 size={13} />} {a.is_published ? "Hide" : "Publish"}</button>
                <ConfirmButton title="Delete this announcement?" onConfirm={() => remove(a.id)}><Trash2 size={13} /> Delete</ConfirmButton>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

export const _adminIcons = { ExternalLink, Link };
