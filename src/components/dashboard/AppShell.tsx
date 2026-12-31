"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  LayoutDashboard, PenSquare, Link2, CalendarDays, FileText, Clock, Send, BarChart3, Sparkles, CreditCard, Settings, LifeBuoy,
  ShieldCheck, Bell, Menu, X, LogOut, Sun, Moon, ChevronDown, Plus, Check, Megaphone, Scissors,
} from "lucide-react";
import { Logo } from "@/components/Logo";
import { ProgressBar, Spinner } from "@/components/ui";

export type ShellUser = { email: string; fullName: string; role: string; theme: "dark" | "light" };
export type ShellWorkspace = { id: string; name: string; plan: string };
export type ShellUsage = {
  planName: string;
  planKey: string;
  publishesUsed: number;
  publishesLimit: number;
  accountsUsed: number;
  accountsLimit: number;
  workspacesUsed: number;
  workspacesLimit: number;
  resetAt: string;
};

const NAV: { href: string; label: string; icon: typeof LayoutDashboard; exact?: boolean; badge?: string }[] = [
  { href: "/dashboard", label: "Overview", icon: LayoutDashboard, exact: true },
  { href: "/dashboard/create", label: "Create Post", icon: PenSquare },
  { href: "/dashboard/clipper", label: "Clipper", icon: Scissors, badge: "Pro" },
  { href: "/dashboard/accounts", label: "Social Accounts", icon: Link2 },
  { href: "/dashboard/calendar", label: "Content Calendar", icon: CalendarDays },
  { href: "/dashboard/drafts", label: "Drafts", icon: FileText },
  { href: "/dashboard/scheduled", label: "Scheduled", icon: Clock },
  { href: "/dashboard/published", label: "Published", icon: Send },
  { href: "/dashboard/analytics", label: "Analytics", icon: BarChart3 },
  { href: "/dashboard/assistant", label: "AI Assistant", icon: Sparkles },
  { href: "/dashboard/billing", label: "Billing", icon: CreditCard },
  { href: "/dashboard/settings", label: "Settings", icon: Settings },
  { href: "/dashboard/help", label: "Help & Support", icon: LifeBuoy },
];

type Notification = { id: string; type: string; title: string; body: string; link: string | null; read_at: string | null; created_at: string };

export function AppShell({
  user,
  workspace,
  workspaces,
  usage,
  announcement,
  children,
}: {
  user: ShellUser;
  workspace: ShellWorkspace;
  workspaces: ShellWorkspace[];
  usage: ShellUsage;
  announcement?: { title: string; body: string; level: string } | null;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [userOpen, setUserOpen] = useState(false);
  const [notifs, setNotifs] = useState<Notification[]>([]);
  const [notifLoading, setNotifLoading] = useState(false);
  const [unread, setUnread] = useState(0);
  const [theme, setTheme] = useState<"dark" | "light">(user.theme);
  const [switching, setSwitching] = useState(false);
  const [bannerDismissed, setBannerDismissed] = useState(false);
  const notifRef = useRef<HTMLDivElement>(null);
  const userRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setMobileOpen(false);
    setNotifOpen(false);
    setUserOpen(false);
  }, [pathname]);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) setNotifOpen(false);
      if (userRef.current && !userRef.current.contains(e.target as Node)) setUserOpen(false);
    };
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, []);

  const loadNotifs = useCallback(async () => {
    setNotifLoading(true);
    try {
      const res = await fetch("/api/notifications");
      if (res.ok) {
        const data = await res.json();
        setNotifs(data.notifications ?? []);
        setUnread(data.unread ?? 0);
      }
    } finally {
      setNotifLoading(false);
    }
  }, []);

  useEffect(() => {
    fetch("/api/notifications")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d) {
          setNotifs(d.notifications ?? []);
          setUnread(d.unread ?? 0);
        }
      })
      .catch(() => {});
  }, [pathname]);

  async function toggleNotifs() {
    const next = !notifOpen;
    setNotifOpen(next);
    setUserOpen(false);
    if (next) {
      await loadNotifs();
    }
  }

  async function markAllRead() {
    await fetch("/api/notifications", { method: "POST" }).catch(() => {});
    setNotifs((list) => list.map((n) => ({ ...n, read_at: n.read_at ?? new Date().toISOString() })));
    setUnread(0);
  }

  function toggleTheme() {
    const next = theme === "dark" ? "light" : "dark";
    setTheme(next);
    document.documentElement.dataset.theme = next;
    document.cookie = `pb_theme=${next}; path=/; max-age=${60 * 60 * 24 * 365}; samesite=lax`;
    fetch("/api/account", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ theme: next }) }).catch(() => {});
  }

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" }).catch(() => {});
    router.push("/");
    router.refresh();
  }

  async function switchWorkspace(id: string) {
    if (id === workspace.id) return;
    setSwitching(true);
    try {
      const res = await fetch("/api/workspaces", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ workspaceId: id, name: "switch" }) });
      if (res.ok) {
        window.location.href = "/dashboard";
      } else {
        setSwitching(false);
      }
    } catch {
      setSwitching(false);
    }
  }

  const sidebar = (
    <div className="flex flex-col h-full">
      <div className="px-4 h-16 flex items-center justify-between shrink-0 border-b" style={{ borderColor: "var(--border)" }}>
        <Logo href="/dashboard" />
        <button type="button" className="lg:hidden btn btn-ghost btn-sm !p-1.5" onClick={() => setMobileOpen(false)} aria-label="Close menu">
          <X size={18} />
        </button>
      </div>

      {/* workspace switcher */}
      <div className="px-3 pt-3">
        <label className="label !mb-1 !text-[0.68rem] uppercase tracking-wider" htmlFor="ws-switch">Workspace</label>
        <div className="relative">
          <select
            id="ws-switch"
            className="input !py-2 !pr-8 appearance-none text-sm font-medium"
            value={workspace.id}
            onChange={(e) => switchWorkspace(e.target.value)}
            disabled={switching}
          >
            {workspaces.map((w) => (
              <option key={w.id} value={w.id}>{w.name}</option>
            ))}
          </select>
          <ChevronDown size={15} className="absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" style={{ color: "var(--muted)" }} />
        </div>
        <div className="flex items-center gap-2 mt-2">
          <span className={`badge ${usage.planKey === "pro" ? "badge-violet" : ""}`}>{usage.planName} plan</span>
          {usage.planKey !== "pro" && (
            <Link href="/dashboard/billing" className="text-xs font-semibold underline" style={{ color: "var(--primary)" }}>Upgrade</Link>
          )}
        </div>
      </div>

      <nav className="flex-1 overflow-y-auto scrollbar-thin px-3 py-3 space-y-0.5" aria-label="Dashboard">
        {NAV.map((item) => {
          const active = item.exact ? pathname === item.href : pathname === item.href || pathname.startsWith(item.href + "/");
          const isCreate = item.href === "/dashboard/create";
          return (
            <Link
              key={item.href}
              href={item.href}
              className="flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors"
              style={{
                color: active ? "var(--fg)" : "var(--muted)",
                background: active ? "color-mix(in srgb, var(--primary) 16%, transparent)" : "transparent",
                boxShadow: active ? "inset 2px 0 0 var(--primary)" : undefined,
              }}
            >
              <item.icon size={17} style={{ color: active || isCreate ? "var(--primary)" : undefined }} />
              <span className="flex-1">{item.label}</span>
              {item.badge && usage.planKey !== "pro" && <span className="badge badge-violet !py-0 !px-1.5 !text-[10px]">{item.badge}</span>}
            </Link>
          );
        })}
        {user.role === "admin" && (
          <>
            <div className="divider my-2" />
            <Link
              href="/admin"
              className="flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors"
              style={{ color: "var(--muted)" }}
            >
              <ShieldCheck size={17} style={{ color: "var(--primary-2)" }} />
              Admin console
            </Link>
          </>
        )}
      </nav>

      {/* usage */}
      <div className="p-3 border-t" style={{ borderColor: "var(--border)" }}>
        <div className="rounded-xl border p-3.5" style={{ borderColor: "var(--border)", background: "var(--surface)" }}>
          <div className="flex items-center justify-between text-xs font-semibold mb-1.5">
            <span>Monthly publishing</span>
            <span style={{ color: "var(--muted)" }}>{usage.publishesUsed} / {usage.publishesLimit}</span>
          </div>
          <ProgressBar value={usage.publishesUsed} max={usage.publishesLimit} tone={usage.publishesUsed >= usage.publishesLimit ? "red" : usage.publishesUsed / Math.max(1, usage.publishesLimit) > 0.8 ? "amber" : "blue"} />
          <div className="mt-2.5 flex items-center justify-between text-xs" style={{ color: "var(--muted)" }}>
            <span>Profiles</span>
            <span>{usage.accountsUsed} / {usage.accountsLimit}</span>
          </div>
          <div className="mt-1 flex items-center justify-between text-xs" style={{ color: "var(--muted)" }}>
            <span>Workspaces</span>
            <span>{usage.workspacesUsed} / {usage.workspacesLimit}</span>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex" style={{ background: "var(--bg)" }}>
      {/* desktop sidebar */}
      <aside className="hidden lg:flex flex-col w-64 shrink-0 fixed inset-y-0 left-0 z-30 border-r" style={{ borderColor: "var(--border)", background: "color-mix(in srgb, var(--bg-2) 88%, transparent)", backdropFilter: "blur(14px)" }}>
        {sidebar}
      </aside>

      {/* mobile drawer */}
      {mobileOpen && (
        <div className="lg:hidden fixed inset-0 z-50">
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm animate-fade-in" onClick={() => setMobileOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-[17rem] max-w-[85vw] border-r animate-fade-in" style={{ borderColor: "var(--border)", background: "var(--bg-2)" }}>
            {sidebar}
          </aside>
        </div>
      )}

      <div className="flex-1 min-w-0 lg:pl-64 flex flex-col">
        {/* topbar */}
        <header className="sticky top-0 z-20 h-16 flex items-center gap-3 px-4 sm:px-6 border-b" style={{ borderColor: "var(--border)", background: "color-mix(in srgb, var(--bg) 85%, transparent)", backdropFilter: "blur(14px)" }}>
          <button type="button" className="lg:hidden btn btn-ghost btn-sm !p-2" onClick={() => setMobileOpen(true)} aria-label="Open menu">
            <Menu size={20} />
          </button>
          <div className="lg:hidden"><Logo href="/dashboard" compact /></div>
          <div className="hidden sm:block text-sm truncate" style={{ color: "var(--muted)" }}>
            <span className="font-medium" style={{ color: "var(--fg)" }}>{workspace.name}</span>
            <span className="mx-2">/</span>
            <span>{NAV.find((n) => (n.exact ? pathname === n.href : pathname.startsWith(n.href)))?.label ?? (pathname.startsWith("/admin") ? "Admin" : "Dashboard")}</span>
          </div>
          <div className="ml-auto flex items-center gap-1.5">
            <Link href="/dashboard/create" className="btn btn-primary btn-sm hidden sm:inline-flex">
              <Plus size={15} /> New post
            </Link>
            <button type="button" className="btn btn-ghost btn-sm !p-2" onClick={toggleTheme} aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"} title="Toggle theme">
              {theme === "dark" ? <Sun size={17} /> : <Moon size={17} />}
            </button>
            <div className="relative" ref={notifRef}>
              <button type="button" className="btn btn-ghost btn-sm !p-2 relative" onClick={toggleNotifs} aria-label={`Notifications${unread ? ` (${unread} unread)` : ""}`}>
                <Bell size={17} />
                {unread > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full text-[10px] font-bold text-white flex items-center justify-center" style={{ background: "var(--danger)" }}>
                    {unread > 9 ? "9+" : unread}
                  </span>
                )}
              </button>
              {notifOpen && (
                <div className="absolute right-0 mt-2 w-[min(22rem,calc(100vw-2rem))] card-solid p-0 overflow-hidden animate-fade-up z-40" style={{ boxShadow: "var(--shadow-glow)" }}>
                  <div className="flex items-center justify-between px-4 py-3 border-b" style={{ borderColor: "var(--border)" }}>
                    <span className="font-semibold text-sm">Notifications</span>
                    <button type="button" className="text-xs underline" style={{ color: "var(--primary)" }} onClick={markAllRead}>Mark all read</button>
                  </div>
                  <div className="max-h-96 overflow-y-auto scrollbar-thin">
                    {notifLoading && notifs.length === 0 && <div className="p-6 flex justify-center"><Spinner /></div>}
                    {!notifLoading && notifs.length === 0 && <p className="p-6 text-sm text-center" style={{ color: "var(--muted)" }}>No notifications yet.</p>}
                    {notifs.map((n) => (
                      <Link key={n.id} href={n.link && n.link.startsWith("/") ? n.link : "/dashboard"} className="block px-4 py-3 border-b text-sm hover:bg-[color:var(--surface-2)]" style={{ borderColor: "var(--border)", background: n.read_at ? undefined : "color-mix(in srgb, var(--primary) 7%, transparent)" }} onClick={() => setNotifOpen(false)}>
                        <div className="flex items-start gap-2">
                          {!n.read_at && <span className="w-1.5 h-1.5 rounded-full mt-1.5 shrink-0" style={{ background: "var(--primary)" }} />}
                          <div className="min-w-0">
                            <p className="font-medium">{n.title}</p>
                            <p className="text-xs mt-0.5" style={{ color: "var(--muted)" }}>{n.body}</p>
                            <p className="text-[11px] mt-1" style={{ color: "var(--subtle)" }}>{new Date(n.created_at).toLocaleString()}</p>
                          </div>
                        </div>
                      </Link>
                    ))}
                  </div>
                </div>
              )}
            </div>
            <div className="relative" ref={userRef}>
              <button type="button" className="flex items-center gap-2 pl-1.5 pr-2.5 py-1.5 rounded-xl hover:bg-[color:var(--surface-2)]" onClick={() => { setUserOpen((v) => !v); setNotifOpen(false); }} aria-label="Account menu">
                <span className="w-8 h-8 rounded-lg brand-gradient text-white text-xs font-bold flex items-center justify-center">
                  {(user.fullName || user.email).slice(0, 1).toUpperCase()}
                </span>
                <ChevronDown size={14} style={{ color: "var(--muted)" }} className="hidden sm:block" />
              </button>
              {userOpen && (
                <div className="absolute right-0 mt-2 w-60 card-solid p-2 animate-fade-up z-40" style={{ boxShadow: "var(--shadow-glow)" }}>
                  <div className="px-3 py-2.5 border-b mb-1.5" style={{ borderColor: "var(--border)" }}>
                    <p className="text-sm font-semibold truncate">{user.fullName || "Account"}</p>
                    <p className="text-xs truncate" style={{ color: "var(--muted)" }}>{user.email}</p>
                  </div>
                  <Link href="/dashboard/settings" className="flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm hover:bg-[color:var(--surface-2)]" onClick={() => setUserOpen(false)}>
                    <Settings size={15} /> Settings
                  </Link>
                  <Link href="/dashboard/billing" className="flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm hover:bg-[color:var(--surface-2)]" onClick={() => setUserOpen(false)}>
                    <CreditCard size={15} /> Billing
                  </Link>
                  {user.role === "admin" && (
                    <Link href="/admin" className="flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm hover:bg-[color:var(--surface-2)]" onClick={() => setUserOpen(false)}>
                      <ShieldCheck size={15} /> Admin console
                    </Link>
                  )}
                  <button type="button" onClick={logout} className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm hover:bg-[color:var(--surface-2)]" style={{ color: "var(--danger)" }}>
                    <LogOut size={15} /> Log out
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        {announcement && !bannerDismissed && (
          <div className="px-4 sm:px-6 pt-4">
            <div className={`badge !rounded-xl !px-4 !py-2.5 !text-[0.82rem] !font-medium w-full !whitespace-normal !justify-start gap-2.5 ${announcement.level === "warning" ? "badge-amber" : announcement.level === "success" ? "badge-green" : "badge-blue"}`}>
              <Megaphone size={15} className="shrink-0" />
              <span className="flex-1"><strong>{announcement.title}</strong> — {announcement.body}</span>
              <button type="button" onClick={() => setBannerDismissed(true)} aria-label="Dismiss announcement"><X size={14} /></button>
            </div>
          </div>
        )}

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1400px] w-full mx-auto">{children}</main>
      </div>
      {switching && (
        <div className="fixed inset-0 z-[60] bg-black/50 flex items-center justify-center text-white">
          <div className="flex items-center gap-2 text-sm"><Spinner /> Switching workspace…</div>
        </div>
      )}
      <span className="hidden"><Check size={1} /></span>
    </div>
  );
}
