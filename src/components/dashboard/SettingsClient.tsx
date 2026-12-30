"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  User, Building2, KeyRound, Image as ImageIcon, AlertTriangle, Save, Plus, Trash2, RefreshCw, Film, ArrowRightLeft, CheckCircle2, ShieldCheck,
} from "lucide-react";
import { Alert, Spinner, ConfirmButton, StatusBadge, EmptyState } from "@/components/ui";

type Workspace = { id: string; name: string; slug: string; plan: string; owner_id: string };
type MediaItem = { id: string; fileName: string; mimeType: string; kind: string; sizeBytes: number; url: string; postId: string | null; createdAt: string };

const TIMEZONES = ["UTC", "Europe/London", "Europe/Berlin", "Europe/Paris", "Europe/Madrid", "America/New_York", "America/Chicago", "America/Denver", "America/Los_Angeles", "America/Sao_Paulo", "Africa/Lagos", "Africa/Johannesburg", "Asia/Dubai", "Asia/Kolkata", "Asia/Singapore", "Asia/Tokyo", "Australia/Sydney"];

function formatBytes(n: number) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

export function SettingsClient({
  user,
  profile,
  currentWorkspace,
  workspaces,
  planKey,
  limits,
}: {
  user: { email: string; createdAt: string };
  profile: { fullName: string; company: string; timezone: string; theme: "dark" | "light"; role: string };
  currentWorkspace: Workspace;
  workspaces: Workspace[];
  planKey: string;
  limits: { maxWorkspaces: number; maxUploadMb: number };
}) {
  const router = useRouter();

  // profile
  const [fullName, setFullName] = useState(profile.fullName);
  const [company, setCompany] = useState(profile.company);
  const [timezone, setTimezone] = useState(profile.timezone || "UTC");
  const [theme, setTheme] = useState(profile.theme);
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileMsg, setProfileMsg] = useState<{ kind: "success" | "error"; text: string } | null>(null);

  // workspace
  const [wsName, setWsName] = useState(currentWorkspace.name);
  const [newWsName, setNewWsName] = useState("");
  const [wsBusy, setWsBusy] = useState<string | null>(null);
  const [wsMsg, setWsMsg] = useState<{ kind: "success" | "error"; text: string } | null>(null);

  // password
  const [pw, setPw] = useState({ current: "", next: "", confirm: "" });
  const [pwBusy, setPwBusy] = useState(false);
  const [pwMsg, setPwMsg] = useState<{ kind: "success" | "error"; text: string } | null>(null);

  // media
  const [media, setMedia] = useState<MediaItem[]>([]);
  const [mediaLoading, setMediaLoading] = useState(true);
  const [mediaMsg, setMediaMsg] = useState<{ kind: "success" | "error"; text: string } | null>(null);
  const [mediaBusy, setMediaBusy] = useState<string | null>(null);

  // danger
  const [del, setDel] = useState({ password: "", confirm: "" });
  const [delBusy, setDelBusy] = useState(false);
  const [delMsg, setDelMsg] = useState<{ kind: "success" | "error"; text: string } | null>(null);

  const loadMedia = useCallback(async () => {
    setMediaLoading(true);
    try {
      const res = await fetch("/api/media");
      const d = await res.json().catch(() => ({}));
      if (res.ok) setMedia(d.media ?? []);
    } finally {
      setMediaLoading(false);
    }
  }, []);

  useEffect(() => {
    loadMedia();
  }, [loadMedia]);

  async function saveProfile(e: React.FormEvent) {
    e.preventDefault();
    setProfileMsg(null);
    setSavingProfile(true);
    try {
      const res = await fetch("/api/account", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ fullName, company, timezone, theme }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) setProfileMsg({ kind: "error", text: data.error ?? "Profile could not be saved." });
      else setProfileMsg({ kind: "success", text: data.message ?? "Profile saved." });
      router.refresh();
    } catch {
      setProfileMsg({ kind: "error", text: "Network error. Try again." });
    } finally {
      setSavingProfile(false);
    }
  }

  function applyTheme(next: "dark" | "light") {
    setTheme(next);
    document.documentElement.dataset.theme = next;
    document.cookie = `pb_theme=${next}; path=/; max-age=${60 * 60 * 24 * 365}; samesite=lax`;
  }

  async function renameWorkspace(e: React.FormEvent) {
    e.preventDefault();
    setWsMsg(null);
    setWsBusy("rename");
    try {
      const res = await fetch("/api/workspaces", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: wsName }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) setWsMsg({ kind: "error", text: data.error ?? "Workspace could not be renamed." });
      else {
        setWsMsg({ kind: "success", text: data.message ?? "Workspace renamed." });
        router.refresh();
      }
    } catch {
      setWsMsg({ kind: "error", text: "Network error. Try again." });
    } finally {
      setWsBusy(null);
    }
  }

  async function createWorkspace(e: React.FormEvent) {
    e.preventDefault();
    setWsMsg(null);
    setWsBusy("create");
    try {
      const res = await fetch("/api/workspaces", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: newWsName }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setWsMsg({ kind: "error", text: data.error ?? "Workspace could not be created." });
        return;
      }
      setNewWsName("");
      setWsMsg({ kind: "success", text: "Workspace created. Use “Switch” to open it." });
      router.refresh();
    } catch {
      setWsMsg({ kind: "error", text: "Network error. Try again." });
    } finally {
      setWsBusy(null);
    }
  }

  async function switchWorkspace(id: string) {
    setWsBusy(`switch:${id}`);
    try {
      const res = await fetch("/api/workspaces", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ workspaceId: id, name: "switch" }) });
      if (res.ok) window.location.href = "/dashboard";
      else setWsMsg({ kind: "error", text: "Could not switch workspace." });
    } finally {
      setWsBusy(null);
    }
  }

  async function deleteWorkspace() {
    setWsMsg(null);
    setWsBusy("delete");
    try {
      const res = await fetch("/api/workspaces", { method: "DELETE" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) setWsMsg({ kind: "error", text: data.error ?? "Workspace could not be deleted." });
      else window.location.href = "/dashboard";
    } catch {
      setWsMsg({ kind: "error", text: "Network error. Try again." });
    } finally {
      setWsBusy(null);
    }
  }

  async function changePassword(e: React.FormEvent) {
    e.preventDefault();
    setPwMsg(null);
    if (pw.next !== pw.confirm) {
      setPwMsg({ kind: "error", text: "New passwords do not match." });
      return;
    }
    setPwBusy(true);
    try {
      const res = await fetch("/api/account", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ currentPassword: pw.current, newPassword: pw.next }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) setPwMsg({ kind: "error", text: data.error ?? "Password could not be changed." });
      else {
        setPwMsg({ kind: "success", text: data.message ?? "Password updated. Other sessions were signed out." });
        setPw({ current: "", next: "", confirm: "" });
      }
    } catch {
      setPwMsg({ kind: "error", text: "Network error. Try again." });
    } finally {
      setPwBusy(false);
    }
  }

  async function deleteMedia(id: string) {
    setMediaBusy(id);
    setMediaMsg(null);
    try {
      const res = await fetch(`/api/media/${id}`, { method: "DELETE" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) setMediaMsg({ kind: "error", text: data.error ?? "Media could not be deleted." });
      else {
        setMedia((m) => m.filter((x) => x.id !== id));
        setMediaMsg({ kind: "success", text: "Media deleted." });
      }
    } finally {
      setMediaBusy(null);
    }
  }

  async function deleteAccount(e: React.FormEvent) {
    e.preventDefault();
    setDelMsg(null);
    if (del.confirm !== "DELETE") {
      setDelMsg({ kind: "error", text: 'Type DELETE exactly to confirm.' });
      return;
    }
    if (!window.confirm("Delete your account and ALL workspaces, posts, media and connections? This cannot be undone.")) return;
    setDelBusy(true);
    try {
      const res = await fetch("/api/account", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password: del.password, confirm: "DELETE" }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setDelMsg({ kind: "error", text: data.error ?? "Account could not be deleted." });
        setDelBusy(false);
        return;
      }
      window.location.href = "/";
    } catch {
      setDelMsg({ kind: "error", text: "Network error. Try again." });
      setDelBusy(false);
    }
  }

  const isOwner = currentWorkspace.owner_id !== "" && workspaces.find((w) => w.id === currentWorkspace.id)?.owner_id !== undefined; // ownership is enforced server-side; UI shows controls to owners
  void isOwner;

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="font-[family-name:var(--font-display)] text-2xl sm:text-3xl font-bold tracking-tight">Settings</h1>
        <p className="mt-1 text-sm" style={{ color: "var(--muted)" }}>Profile, workspace, security, media library and account deletion.</p>
      </div>

      {/* profile */}
      <section className="card p-5 sm:p-6">
        <h2 className="font-[family-name:var(--font-display)] text-lg font-semibold inline-flex items-center gap-2 mb-4"><User size={17} style={{ color: "var(--primary)" }} /> Profile</h2>
        {profileMsg && <div className="mb-4"><Alert kind={profileMsg.kind} onClose={() => setProfileMsg(null)}>{profileMsg.text}</Alert></div>}
        <form onSubmit={saveProfile} className="space-y-4">
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="label" htmlFor="set-name">Full name</label>
              <input id="set-name" className="input" required maxLength={80} value={fullName} onChange={(e) => setFullName(e.target.value)} />
            </div>
            <div>
              <label className="label" htmlFor="set-email">Email</label>
              <input id="set-email" className="input" value={user.email} disabled />
              <p className="mt-1 text-xs" style={{ color: "var(--subtle)" }}>Email changes are not available in Phase 1.</p>
            </div>
            <div>
              <label className="label" htmlFor="set-company">Company <span className="font-normal">(optional)</span></label>
              <input id="set-company" className="input" maxLength={80} value={company} onChange={(e) => setCompany(e.target.value)} placeholder="Acme Studio" />
            </div>
            <div>
              <label className="label" htmlFor="set-tz">Time zone</label>
              <select id="set-tz" className="input" value={timezone} onChange={(e) => setTimezone(e.target.value)}>
                {Array.from(new Set([timezone, ...TIMEZONES])).map((tz) => <option key={tz} value={tz}>{tz}</option>)}
              </select>
            </div>
          </div>
          <div>
            <span className="label">Dashboard theme</span>
            <div className="flex gap-2">
              <button type="button" className={`chip ${theme === "dark" ? "chip-active" : ""}`} onClick={() => applyTheme("dark")}>Dark navy</button>
              <button type="button" className={`chip ${theme === "light" ? "chip-active" : ""}`} onClick={() => applyTheme("light")}>Light</button>
            </div>
            <p className="mt-1.5 text-xs" style={{ color: "var(--subtle)" }}>The theme applies immediately and is saved with your profile.</p>
          </div>
          <div className="flex items-center gap-3">
            <button type="submit" className="btn btn-primary" disabled={savingProfile}>{savingProfile ? <Spinner /> : <Save size={15} />} Save profile</button>
            <span className="text-xs" style={{ color: "var(--subtle)" }}>Role: {profile.role}</span>
          </div>
        </form>
      </section>

      {/* workspaces */}
      <section className="card p-5 sm:p-6">
        <div className="flex items-center justify-between gap-3 mb-4">
          <h2 className="font-[family-name:var(--font-display)] text-lg font-semibold inline-flex items-center gap-2"><Building2 size={17} style={{ color: "var(--primary)" }} /> Workspaces</h2>
          <span className="badge badge-blue">{workspaces.length} / {limits.maxWorkspaces} used</span>
        </div>
        {wsMsg && <div className="mb-4"><Alert kind={wsMsg.kind} onClose={() => setWsMsg(null)}>{wsMsg.text}</Alert></div>}

        <div className="rounded-xl border overflow-hidden mb-4" style={{ borderColor: "var(--border)" }}>
          {workspaces.map((w, i) => (
            <div key={w.id} className="flex flex-wrap items-center gap-2 px-3.5 py-3 text-sm" style={{ borderTop: i === 0 ? "none" : "1px solid var(--border)" }}>
              <span className="font-medium truncate flex-1 min-w-[8rem]">{w.name}</span>
              <StatusBadge status={w.plan} />
              {w.id === currentWorkspace.id ? <span className="badge badge-green"><CheckCircle2 size={11} /> Active</span> : (
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => switchWorkspace(w.id)} disabled={wsBusy !== null}>{wsBusy === `switch:${w.id}` ? <Spinner /> : <ArrowRightLeft size={12} />} Switch</button>
              )}
            </div>
          ))}
        </div>

        <form onSubmit={renameWorkspace} className="flex flex-col sm:flex-row gap-2 mb-4">
          <div className="flex-1">
            <label className="label" htmlFor="ws-rename">Rename current workspace</label>
            <input id="ws-rename" className="input" value={wsName} onChange={(e) => setWsName(e.target.value)} maxLength={60} required minLength={2} />
          </div>
          <button type="submit" className="btn btn-secondary sm:self-end" disabled={wsBusy !== null || wsName.trim() === currentWorkspace.name}>{wsBusy === "rename" ? <Spinner /> : <Save size={15} />} Rename</button>
        </form>

        <form onSubmit={createWorkspace} className="flex flex-col sm:flex-row gap-2">
          <div className="flex-1">
            <label className="label" htmlFor="ws-new">Create a new private workspace</label>
            <input id="ws-new" className="input" value={newWsName} onChange={(e) => setNewWsName(e.target.value)} maxLength={60} minLength={2} required placeholder="Client campaign" />
          </div>
          <button type="submit" className="btn btn-primary sm:self-end" disabled={wsBusy !== null || workspaces.length >= limits.maxWorkspaces}>
            {wsBusy === "create" ? <Spinner /> : <Plus size={15} />} Create workspace
          </button>
        </form>
        {workspaces.length >= limits.maxWorkspaces && (
          <p className="mt-2 text-xs" style={{ color: "var(--muted)" }}>
            You reached your plan&apos;s workspace limit ({limits.maxWorkspaces}). <Link href="/dashboard/billing" className="underline" style={{ color: "var(--primary)" }}>Upgrade to Pro</Link> for more.
          </p>
        )}

        {workspaces.length > 1 && currentWorkspace.id !== undefined && (
          <div className="mt-5 pt-4 flex flex-wrap items-center justify-between gap-3" style={{ borderTop: "1px solid var(--border)" }}>
            <p className="text-xs" style={{ color: "var(--muted)" }}>Deleting the current workspace removes its posts, media and connections permanently.</p>
            <ConfirmButton title={`Delete workspace “${currentWorkspace.name}”?`} description="All posts, destinations, media files and connected accounts in this workspace are deleted permanently." onConfirm={deleteWorkspace} disabled={wsBusy !== null}>
              {wsBusy === "delete" ? <Spinner /> : <Trash2 size={13} />} Delete current workspace
            </ConfirmButton>
          </div>
        )}
      </section>

      {/* security */}
      <section className="card p-5 sm:p-6">
        <h2 className="font-[family-name:var(--font-display)] text-lg font-semibold inline-flex items-center gap-2 mb-4"><KeyRound size={17} style={{ color: "var(--primary)" }} /> Security</h2>
        {pwMsg && <div className="mb-4"><Alert kind={pwMsg.kind} onClose={() => setPwMsg(null)}>{pwMsg.text}</Alert></div>}
        <form onSubmit={changePassword} className="grid sm:grid-cols-3 gap-4">
          <div>
            <label className="label" htmlFor="pw-cur">Current password</label>
            <input id="pw-cur" className="input" type="password" autoComplete="current-password" required value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} />
          </div>
          <div>
            <label className="label" htmlFor="pw-new">New password</label>
            <input id="pw-new" className="input" type="password" autoComplete="new-password" required minLength={8} value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} placeholder="8+ chars, letter and number" />
          </div>
          <div>
            <label className="label" htmlFor="pw-conf">Confirm new password</label>
            <input id="pw-conf" className="input" type="password" autoComplete="new-password" required value={pw.confirm} onChange={(e) => setPw({ ...pw, confirm: e.target.value })} />
          </div>
          <div className="sm:col-span-3 flex items-center gap-3">
            <button type="submit" className="btn btn-primary" disabled={pwBusy}>{pwBusy ? <Spinner /> : <ShieldCheck size={15} />} Update password</button>
            <span className="text-xs" style={{ color: "var(--subtle)" }}>All other sessions are signed out after a password change.</span>
          </div>
        </form>
      </section>

      {/* media */}
      <section className="card p-5 sm:p-6">
        <div className="flex items-center justify-between gap-3 mb-4">
          <h2 className="font-[family-name:var(--font-display)] text-lg font-semibold inline-flex items-center gap-2"><ImageIcon size={17} style={{ color: "var(--primary)" }} /> Media library</h2>
          <button type="button" className="btn btn-ghost btn-sm" onClick={loadMedia}><RefreshCw size={13} className={mediaLoading ? "animate-spin" : ""} /> Refresh</button>
        </div>
        {mediaMsg && <div className="mb-4"><Alert kind={mediaMsg.kind} onClose={() => setMediaMsg(null)}>{mediaMsg.text}</Alert></div>}
        {mediaLoading ? (
          <div className="py-8 flex justify-center"><Spinner /></div>
        ) : media.length === 0 ? (
          <EmptyState icon={<ImageIcon size={22} />} title="No media yet" description="Upload files from the composer. They stay in your private workspace library." action={<Link href="/dashboard/create" className="btn btn-primary btn-sm">Open composer</Link>} />
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
            {media.map((m) => (
              <div key={m.id} className="rounded-xl border overflow-hidden" style={{ borderColor: "var(--border)" }}>
                <div className="h-28 relative" style={{ background: "var(--surface-2)" }}>
                  {m.kind === "image" ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={m.url} alt={m.fileName} className="w-full h-full object-cover" />
                  ) : (
                    <span className="w-full h-full flex items-center justify-center"><Film size={26} style={{ color: "var(--primary)" }} /></span>
                  )}
                  {m.postId && <span className="absolute top-1.5 left-1.5 badge badge-blue !bg-[color:var(--surface-solid)]">In a post</span>}
                </div>
                <div className="p-2.5">
                  <p className="text-xs font-medium truncate" title={m.fileName}>{m.fileName}</p>
                  <div className="flex items-center justify-between mt-1.5">
                    <span className="text-[11px]" style={{ color: "var(--subtle)" }}>{formatBytes(m.sizeBytes)} · {m.mimeType.split("/")[1]?.toUpperCase()}</span>
                    <ConfirmButton className="btn btn-ghost btn-sm !p-1 !text-[color:var(--danger)]" title={`Delete ${m.fileName}?`} description="The file is removed from your library and from storage." onConfirm={() => deleteMedia(m.id)} disabled={mediaBusy === m.id}>
                      {mediaBusy === m.id ? <Spinner /> : <Trash2 size={13} />}
                    </ConfirmButton>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
        <p className="mt-3 text-xs" style={{ color: "var(--subtle)" }}>Your plan allows uploads up to {limits.maxUploadMb} MB per file. Files attached to scheduled posts cannot be deleted until the schedule is cancelled.</p>
      </section>

      {/* danger zone */}
      <section className="card p-5 sm:p-6" style={{ borderColor: "color-mix(in srgb, var(--danger) 40%, transparent)" }}>
        <h2 className="font-[family-name:var(--font-display)] text-lg font-semibold inline-flex items-center gap-2" style={{ color: "var(--danger)" }}><AlertTriangle size={18} /> Danger zone</h2>
        <p className="mt-1.5 text-sm" style={{ color: "var(--muted)" }}>
          Deleting your account permanently removes your profile, every workspace you own, all posts, destinations, media files, jobs and connected account tokens. This cannot be undone.
        </p>
        {delMsg && <div className="mt-4"><Alert kind={delMsg.kind}>{delMsg.text}</Alert></div>}
        <form onSubmit={deleteAccount} className="mt-4 grid sm:grid-cols-[1fr_1fr_auto] gap-3 items-end">
          <div>
            <label className="label" htmlFor="del-pw">Your password</label>
            <input id="del-pw" className="input" type="password" autoComplete="current-password" required value={del.password} onChange={(e) => setDel({ ...del, password: e.target.value })} />
          </div>
          <div>
            <label className="label" htmlFor="del-confirm">Type DELETE to confirm</label>
            <input id="del-confirm" className="input" required value={del.confirm} onChange={(e) => setDel({ ...del, confirm: e.target.value })} placeholder="DELETE" />
          </div>
          <button type="submit" className="btn btn-danger" disabled={delBusy}>{delBusy ? <Spinner /> : <Trash2 size={15} />} Delete my account</button>
        </form>
      </section>
    </div>
  );
}
