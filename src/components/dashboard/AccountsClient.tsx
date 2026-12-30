"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Link2, ShieldCheck, KeyRound, RefreshCw, Trash2, CheckCircle2, AlertTriangle, ExternalLink, Info, Unplug, Settings2, X,
} from "lucide-react";
import { Alert, Spinner, StatusBadge, PageLoader, ConfirmButton, EmptyState } from "@/components/ui";
import { PlatformBadge } from "@/components/PlatformIcon";
import { PLATFORM_LIST, PLATFORMS, type PlatformId } from "@/lib/platforms";

type Account = {
  id: string;
  platform: PlatformId;
  platformName: string;
  account_name: string;
  account_handle: string | null;
  account_avatar_url: string | null;
  status: string;
  status_error: string | null;
  tokenState: string;
  token_expires_at: string | null;
  last_validated_at: string | null;
  last_refreshed_at: string | null;
  connected_at: string | null;
  metadata: Record<string, any>;
};

type Provider = { platform: PlatformId; name: string; configured: boolean; missing: string[]; connectionMethod: "oauth" | "credentials" };

const CREDENTIAL_FIELDS: Record<string, { name: string; label: string; placeholder: string; type?: string }[]> = {
  telegram: [
    { name: "botToken", label: "Bot token", placeholder: "123456789:AAExampleTokenFromBotFather", type: "password" },
    { name: "chatId", label: "Channel @username or chat ID", placeholder: "@mychannel or -1001234567890" },
  ],
  medium: [{ name: "token", label: "Integration token", placeholder: "Paste your Medium integration token", type: "password" }],
  bluesky: [
    { name: "handle", label: "Handle", placeholder: "you.bsky.social" },
    { name: "appPassword", label: "App password", placeholder: "xxxx-xxxx-xxxx-xxxx", type: "password" },
  ],
};

function AccountsInner() {
  const router = useRouter();
  const sp = useSearchParams();
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [providers, setProviders] = useState<Provider[]>([]);
  const [limits, setLimits] = useState<{ socialAccounts: { used: number; limit: number }; plan: string } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ kind: "success" | "error" | "info"; text: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  // connect modal (credentials or options)
  const [modal, setModal] = useState<{ platform: PlatformId; mode: "credentials" | "options" } | null>(null);
  const [form, setForm] = useState<Record<string, string>>({});
  const [modalError, setModalError] = useState<string | null>(null);
  const [modalBusy, setModalBusy] = useState(false);

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const res = await fetch("/api/social/accounts");
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "Could not load accounts.");
      setAccounts(data.accounts ?? []);
      setProviders(data.providers ?? []);
      setLimits(data.limits ?? null);
      setError(null);
    } catch (e: any) {
      setError(e?.message ?? "Could not load accounts.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    // Surface the OAuth callback result once, then clean the URL.
    const connected = sp.get("connected");
    const err = sp.get("error");
    if (connected) {
      setNotice({ kind: "success", text: `${PLATFORMS[connected as PlatformId]?.name ?? connected} account connected and verified.` });
      router.replace("/dashboard/accounts");
    } else if (err) {
      setNotice({ kind: "error", text: err });
      router.replace("/dashboard/accounts");
    }
  }, [sp, router]);

  const providerFor = (platform: PlatformId) => providers.find((p) => p.platform === platform);
  const activeAccounts = accounts.filter((a) => a.status !== "disconnected");
  const disconnectedAccounts = accounts.filter((a) => a.status === "disconnected");

  function openConnect(platform: PlatformId) {
    const p = providerFor(platform);
    if (!p) return;
    if (p.connectionMethod === "credentials") {
      setForm({});
      setModalError(null);
      setModal({ platform, mode: "credentials" });
    } else if (platform === "reddit") {
      setForm({ subreddit: "" });
      setModalError(null);
      setModal({ platform, mode: "options" });
    } else {
      startOAuth(platform, {});
    }
  }

  async function startOAuth(platform: PlatformId, options: Record<string, string>) {
    setBusy(`connect:${platform}`);
    setNotice(null);
    setModalError(null);
    try {
      const res = await fetch("/api/social/connect", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ platform, options }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (modal) setModalError(data.error ?? "Connection could not start.");
        else setNotice({ kind: "error", text: data.error ?? "Connection could not start." });
        if (data.code === "plan_limit" || data.code === "setup_required") load(true);
        return;
      }
      if (data.kind === "redirect" && data.url) {
        window.location.href = data.url;
        return;
      }
      if (data.kind === "connected") {
        setModal(null);
        setNotice({ kind: "success", text: data.message ?? "Account connected." });
        load(true);
      }
    } catch {
      setNotice({ kind: "error", text: "Network error while starting the connection." });
    } finally {
      setBusy(null);
    }
  }

  async function submitModal(e: React.FormEvent) {
    e.preventDefault();
    if (!modal) return;
    setModalError(null);
    const platform = modal.platform;
    if (modal.mode === "options") {
      if (!String(form.subreddit ?? "").replace(/^\/?r\//i, "").trim()) {
        setModalError("Enter the default subreddit for your posts.");
        return;
      }
      await startOAuth(platform, { subreddit: String(form.subreddit).replace(/^\/?r\//i, "").trim() });
      return;
    }
    setModalBusy(true);
    try {
      const credentials = Object.fromEntries(Object.entries(form).map(([k, v]) => [k, String(v ?? "").trim()]));
      const res = await fetch("/api/social/connect", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ platform, credentials }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setModalError(data.error ?? "The credentials were rejected.");
        return;
      }
      setModal(null);
      setNotice({ kind: "success", text: data.message ?? "Account connected and verified." });
      load(true);
    } catch {
      setModalError("Network error. Try again.");
    } finally {
      setModalBusy(false);
    }
  }

  async function accountAction(account: Account, action: "validate" | "refresh") {
    setBusy(`${action}:${account.id}`);
    setNotice(null);
    try {
      const res = await fetch(`/api/social/accounts/${account.id}/${action}`, { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) setNotice({ kind: "error", text: data.error ?? "Action failed." });
      else if (data.ok) setNotice({ kind: "success", text: data.message ?? "Done." });
      else setNotice({ kind: "info", text: data.message ?? "No change." });
      await load(true);
    } catch {
      setNotice({ kind: "error", text: "Network error. Try again." });
    } finally {
      setBusy(null);
    }
  }

  async function disconnect(account: Account) {
    setBusy(`disconnect:${account.id}`);
    setNotice(null);
    try {
      const res = await fetch(`/api/social/accounts/${account.id}`, { method: "DELETE" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) setNotice({ kind: "error", text: data.error ?? "Disconnect failed." });
      else setNotice({ kind: "success", text: data.message ?? "Account disconnected." });
      await load(true);
    } catch {
      setNotice({ kind: "error", text: "Network error. Try again." });
    } finally {
      setBusy(null);
    }
  }

  if (loading) return <PageLoader label="Loading social accounts" />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-[family-name:var(--font-display)] text-2xl sm:text-3xl font-bold tracking-tight">Social Accounts</h1>
          <p className="mt-1 text-sm" style={{ color: "var(--muted)" }}>
            Connect accounts through each platform&apos;s official authorization. Tokens are encrypted before they are stored.
          </p>
        </div>
        {limits && (
          <div className="card px-4 py-2.5 text-sm">
            <span style={{ color: "var(--muted)" }}>Connected profiles: </span>
            <strong>{limits.socialAccounts.used} / {limits.socialAccounts.limit}</strong>
            {limits.plan !== "pro" && (
              <Link href="/dashboard/billing" className="ml-2 text-xs font-semibold underline" style={{ color: "var(--primary)" }}>Upgrade</Link>
            )}
          </div>
        )}
      </div>

      {error && <Alert kind="error" title="Could not load accounts">{error}</Alert>}
      {notice && <Alert kind={notice.kind} onClose={() => setNotice(null)}>{notice.text}</Alert>}

      {/* connected accounts */}
      <section>
        <div className="flex items-center justify-between mb-3">
          <h2 className="font-[family-name:var(--font-display)] text-lg font-semibold">Your connections</h2>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => load(true)}><RefreshCw size={13} /> Refresh status</button>
        </div>
        {activeAccounts.length === 0 ? (
          <div className="card">
            <EmptyState
              icon={<Unplug size={22} />}
              title="No connected accounts yet"
              description="Pick a network below and authorize it. If a network's app credentials are not configured on this server, you will see exactly what is missing — no fake connections."
            />
          </div>
        ) : (
          <div className="grid gap-3 lg:grid-cols-2">
            {activeAccounts.map((a) => (
              <article key={a.id} className="card p-4">
                <div className="flex items-start gap-3">
                  <PlatformBadge platform={a.platform} size={42} iconSize={19} />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-semibold truncate">{a.account_name}</h3>
                      <StatusBadge status={a.status} />
                      {a.status === "connected" && a.tokenState !== "unknown" && <StatusBadge status={a.tokenState} />}
                    </div>
                    <p className="text-xs mt-0.5" style={{ color: "var(--muted)" }}>
                      {a.platformName}{a.account_handle ? ` · ${a.account_handle}` : ""}
                      {a.platform === "reddit" && a.metadata?.subreddit ? ` · posts to r/${a.metadata.subreddit}` : ""}
                      {a.platform === "pinterest" && a.metadata?.boardName ? ` · board: ${a.metadata.boardName}` : ""}
                    </p>
                    {a.status_error && <p className="mt-1.5 text-xs break-words" style={{ color: "var(--danger)" }}>{a.status_error}</p>}
                    <p className="mt-2 text-[11px] flex flex-wrap gap-x-3 gap-y-0.5" style={{ color: "var(--subtle)" }}>
                      <span>Connected {a.connected_at ? new Date(a.connected_at).toLocaleString() : "—"}</span>
                      <span>Validated {a.last_validated_at ? new Date(a.last_validated_at).toLocaleString() : "never"}</span>
                      {a.token_expires_at && <span>Token expires {new Date(a.token_expires_at).toLocaleString()}</span>}
                    </p>
                  </div>
                </div>
                <div className="mt-3.5 flex flex-wrap gap-2">
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => accountAction(a, "validate")} disabled={busy !== null}>
                    {busy === `validate:${a.id}` ? <Spinner /> : <ShieldCheck size={13} />} Validate
                  </button>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => accountAction(a, "refresh")} disabled={busy !== null}>
                    {busy === `refresh:${a.id}` ? <Spinner /> : <KeyRound size={13} />} Refresh token
                  </button>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => openConnect(a.platform)} disabled={busy !== null}>
                    <RefreshCw size={13} /> Reconnect
                  </button>
                  <ConfirmButton
                    className="btn btn-ghost btn-sm !text-[color:var(--danger)]"
                    title={`Disconnect ${a.account_name}?`}
                    description="Stored tokens are deleted and scheduled destinations for this account are cancelled. Publishing history is kept."
                    onConfirm={() => disconnect(a)}
                    disabled={busy !== null}
                  >
                    {busy === `disconnect:${a.id}` ? <Spinner /> : <Trash2 size={13} />} Disconnect
                  </ConfirmButton>
                </div>
              </article>
            ))}
          </div>
        )}
        {disconnectedAccounts.length > 0 && (
          <p className="mt-3 text-xs" style={{ color: "var(--subtle)" }}>
            {disconnectedAccounts.length} previously connected account{disconnectedAccounts.length === 1 ? " is" : "s are"} disconnected. Reconnect from the cards below to restore {disconnectedAccounts.length === 1 ? "it" : "them"}.
          </p>
        )}
      </section>

      {/* integrations */}
      <section>
        <div className="mb-3">
          <h2 className="font-[family-name:var(--font-display)] text-lg font-semibold">Supported platforms</h2>
          <p className="text-sm mt-0.5" style={{ color: "var(--muted)" }}>
            “Ready” means the server has the app credentials for that network. “Setup required” shows the exact configuration keys that are still missing.
          </p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {PLATFORM_LIST.map((meta) => {
            const p = providerFor(meta.id);
            const connected = activeAccounts.filter((a) => a.platform === meta.id);
            const configured = p?.configured ?? false;
            return (
              <article key={meta.id} className="card p-4 flex flex-col">
                <div className="flex items-center gap-3">
                  <PlatformBadge platform={meta.id} size={40} iconSize={18} />
                  <div className="min-w-0 flex-1">
                    <h3 className="font-semibold">{meta.name}</h3>
                    <p className="text-[11px]" style={{ color: "var(--subtle)" }}>{meta.category} · {meta.connectionMethod === "oauth" ? "OAuth" : "App login"}</p>
                  </div>
                  {configured ? (
                    connected.length > 0 ? <span className="badge badge-green"><CheckCircle2 size={11} /> {connected.length} connected</span> : <span className="badge badge-blue">Ready</span>
                  ) : (
                    <span className="badge badge-amber"><AlertTriangle size={11} /> Setup required</span>
                  )}
                </div>
                <p className="mt-2.5 text-xs leading-relaxed flex-1" style={{ color: "var(--muted)" }}>{meta.description}</p>

                {!configured && p && (
                  <div className="mt-3 rounded-lg border p-2.5 text-[11px]" style={{ borderColor: "color-mix(in srgb, var(--warning) 30%, transparent)", background: "color-mix(in srgb, var(--warning) 7%, transparent)" }}>
                    <p className="font-semibold" style={{ color: "var(--warning)" }}>Server setup required</p>
                    <p className="mt-0.5" style={{ color: "var(--muted)" }}>Add these environment variables, then restart the server:</p>
                    <p className="mt-1 mono break-all" style={{ color: "var(--fg)" }}>{p.missing.join(", ")}</p>
                  </div>
                )}
                {meta.connectionMethod === "credentials" && configured && (
                  <p className="mt-3 text-[11px]" style={{ color: "var(--subtle)" }}>{meta.credentialHint}</p>
                )}

                <div className="mt-3.5 flex items-center gap-2">
                  {configured ? (
                    <button type="button" className="btn btn-primary btn-sm" onClick={() => openConnect(meta.id)} disabled={busy !== null}>
                      {busy === `connect:${meta.id}` ? <Spinner /> : meta.connectionMethod === "oauth" ? <ShieldCheck size={13} /> : <KeyRound size={13} />}
                      {connected.length > 0 ? "Connect another" : "Connect"}
                    </button>
                  ) : (
                    <button type="button" className="btn btn-secondary btn-sm" disabled title="Add the missing server configuration first">
                      <Settings2 size={13} /> Awaiting configuration
                    </button>
                  )}
                  <a href={meta.docsUrl} target="_blank" rel="noreferrer noopener" className="btn btn-ghost btn-sm">
                    Docs <ExternalLink size={12} />
                  </a>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      <div className="card p-4 flex gap-3 text-sm" style={{ color: "var(--muted)" }}>
        <Info size={17} className="shrink-0 mt-0.5" style={{ color: "var(--primary)" }} />
        <p>
          An account is saved only after the platform confirms the authorization and returns the account profile. For OAuth networks, make sure the redirect URI <span className="mono text-xs" style={{ color: "var(--fg)" }}>{typeof window !== "undefined" ? `${window.location.origin}/api/social/callback/<platform>` : "/api/social/callback/<platform>"}</span> is allow-listed in the platform&apos;s developer app.
        </p>
      </div>

      {/* modal */}
      {modal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label={`Connect ${PLATFORMS[modal.platform].name}`}>
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={() => !modalBusy && setModal(null)} />
          <form onSubmit={submitModal} className="card-solid relative w-full max-w-md p-5 sm:p-6 animate-fade-up">
            <div className="flex items-start justify-between gap-3 mb-1">
              <div className="flex items-center gap-3">
                <PlatformBadge platform={modal.platform} size={40} iconSize={18} />
                <div>
                  <h2 className="font-[family-name:var(--font-display)] text-lg font-semibold">{modal.mode === "credentials" ? `Connect ${PLATFORMS[modal.platform].name}` : `${PLATFORMS[modal.platform].name} connection options`}</h2>
                  <p className="text-xs" style={{ color: "var(--muted)" }}>Credentials are verified live before the account is saved.</p>
                  {limits && (
                    <p className="text-[11px] mt-0.5" style={{ color: "var(--subtle)" }}>Connected profiles: {limits.socialAccounts.used} / {limits.socialAccounts.limit} ({limits.plan === "pro" ? "Pro" : "Free"})</p>
                  )}
                </div>
              </div>
              <button type="button" className="btn btn-ghost btn-sm !p-1.5" onClick={() => setModal(null)} aria-label="Close" disabled={modalBusy}><X size={18} /></button>
            </div>

            <div className="mt-4 space-y-3.5">
              {modalError && <Alert kind="error">{modalError}</Alert>}
              {modal.mode === "credentials" && (
                <>
                  <div className="rounded-xl border p-3 text-xs leading-relaxed" style={{ borderColor: "var(--border)", background: "var(--surface-2)", color: "var(--muted)" }}>
                    {PLATFORMS[modal.platform].setupSteps?.length ? (
                      <>
                        <p className="font-semibold mb-1" style={{ color: "var(--fg)" }}>How to get the details</p>
                        <ol className="list-decimal pl-4 space-y-1">
                          {PLATFORMS[modal.platform].setupSteps!.map((step, i) => (
                            <li key={i}>{step}</li>
                          ))}
                        </ol>
                        {PLATFORMS[modal.platform].credentialHelp && (
                          <a
                            href={PLATFORMS[modal.platform].credentialHelp!.url}
                            target="_blank"
                            rel="noreferrer noopener"
                            className="mt-2 inline-flex items-center gap-1 font-semibold underline"
                            style={{ color: "var(--primary)" }}
                          >
                            {PLATFORMS[modal.platform].credentialHelp!.label} <ExternalLink size={11} />
                          </a>
                        )}
                      </>
                    ) : (
                      PLATFORMS[modal.platform].credentialHint
                    )}
                  </div>
                  {(CREDENTIAL_FIELDS[modal.platform] ?? []).map((f) => (
                    <div key={f.name}>
                      <label className="label" htmlFor={`cf-${f.name}`}>{f.label}</label>
                      <input id={`cf-${f.name}`} className="input" type={f.type ?? "text"} value={form[f.name] ?? ""} onChange={(e) => setForm({ ...form, [f.name]: e.target.value })} placeholder={f.placeholder} required autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} />
                    </div>
                  ))}
                </>
              )}
              {modal.mode === "options" && (
                <>
                  <div className="rounded-xl border p-3 text-xs leading-relaxed" style={{ borderColor: "var(--border)", background: "var(--surface-2)", color: "var(--muted)" }}>
                    Reddit needs a destination subreddit. You must be able to post there, and the subreddit is checked when you authorize.
                  </div>
                  <div>
                    <label className="label" htmlFor="cf-subreddit">Default subreddit</label>
                    <input id="cf-subreddit" className="input" value={form.subreddit ?? ""} onChange={(e) => setForm({ ...form, subreddit: e.target.value })} placeholder="webdev" required />
                  </div>
                </>
              )}
            </div>

            <div className="mt-5 flex flex-col-reverse sm:flex-row gap-2 sm:justify-end">
              <button type="button" className="btn btn-secondary" onClick={() => setModal(null)} disabled={modalBusy || busy !== null}>Cancel</button>
              <button type="submit" className="btn btn-primary" disabled={modalBusy || busy !== null}>
                {modalBusy || busy ? <Spinner /> : modal.mode === "options" ? <ShieldCheck size={15} /> : <Link2 size={15} />}
                {modal.mode === "options" ? "Continue to authorization" : "Verify and connect"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

export function AccountsClient() {
  return (
    <Suspense fallback={<PageLoader label="Loading social accounts" />}>
      <AccountsInner />
    </Suspense>
  );
}
