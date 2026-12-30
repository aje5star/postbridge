"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { PenSquare, RefreshCw, Trash2, XCircle, RotateCcw, ExternalLink, Search, CalendarClock, Clock, FileText, Image as ImageIcon, CircleAlert } from "lucide-react";
import { StatusBadge, EmptyState, Alert, ConfirmButton, PageLoader, Spinner } from "@/components/ui";
import { PlatformBadge } from "@/components/PlatformIcon";
import type { PlatformId } from "@/lib/platforms";

type Dest = {
  id: string;
  platform: string;
  status: string;
  caption: string;
  scheduled_for: string | null;
  published_at: string | null;
  external_url: string | null;
  error_message: string | null;
  error_code: string | null;
  attempt_count: number;
  account_name: string | null;
  account_handle: string | null;
};

type Post = {
  id: string;
  title: string;
  base_caption: string;
  link_url: string | null;
  status: string;
  scheduled_for: string | null;
  published_at: string | null;
  updated_at: string;
  destinations: Dest[];
  media: { id: string; file_name: string; mime_type: string; kind: string }[];
};

const VIEW_COPY: Record<string, { title: string; subtitle: string; emptyTitle: string; emptyText: string; cta?: string }> = {
  drafts: { title: "Drafts", subtitle: "Work in progress. Nothing is queued until you schedule or publish.", emptyTitle: "No drafts yet", emptyText: "Start a post in the composer and save it as a draft to finish later.", cta: "Create a post" },
  scheduled: { title: "Scheduled", subtitle: "Queued destinations waiting for their run time, plus anything in progress.", emptyTitle: "Nothing scheduled", emptyText: "Schedule a post from the composer and it will appear here with its exact date and time.", cta: "Schedule a post" },
  published: { title: "Published", subtitle: "Destinations that a platform confirmed with a post ID.", emptyTitle: "Nothing published yet", emptyText: "Once a destination is confirmed by its platform, it shows up here with a link.", cta: "Publish a post" },
  failed: { title: "Failed publishing jobs", subtitle: "Destinations a platform rejected after all retries. The platform message is shown.", emptyTitle: "No failed jobs", emptyText: "Failed destinations appear here with the exact error returned by the platform.", cta: undefined },
};

export function PostList({ view, showSearch = true }: { view: "drafts" | "scheduled" | "published" | "failed"; showSearch?: boolean }) {
  const copy = VIEW_COPY[view];
  const [posts, setPosts] = useState<Post[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ kind: "success" | "error"; text: string } | null>(null);
  const [q, setQ] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const load = useCallback(
    async (opts: { silent?: boolean } = {}) => {
      if (!opts.silent) setLoading(true);
      try {
        const params = new URLSearchParams({ view });
        if (q.trim()) params.set("q", q.trim());
        const res = await fetch(`/api/posts?${params.toString()}`);
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error ?? "Could not load posts.");
        setPosts(data.posts ?? []);
        setError(null);
      } catch (e: any) {
        if (!opts.silent) setError(e?.message ?? "Could not load posts.");
      } finally {
        setLoading(false);
      }
    },
    [view, q]
  );

  useEffect(() => {
    const t = setTimeout(() => load(), q ? 250 : 0);
    return () => clearTimeout(t);
  }, [load, q]);

  // Auto-refresh while any destination is still in flight so real results show up without a manual reload.
  useEffect(() => {
    const inFlight = posts.some((p) => p.destinations.some((d) => d.status === "pending" || d.status === "processing"));
    if (!inFlight) return;
    timer.current = setTimeout(() => load({ silent: true }), 2500);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [posts, load]);

  async function action(path: string, method: string, body: any, okText: string, id: string) {
    setBusyId(id);
    setNotice(null);
    try {
      const res = await fetch(path, { method, headers: body ? { "Content-Type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setNotice({ kind: "error", text: data.error ?? "Action failed." });
      } else {
        setNotice({ kind: "success", text: data.message ?? okText });
      }
      await load({ silent: true });
    } catch {
      setNotice({ kind: "error", text: "Network error. Try again." });
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3 mb-5">
        <div>
          <h1 className="font-[family-name:var(--font-display)] text-2xl sm:text-3xl font-bold tracking-tight">{copy.title}</h1>
          <p className="mt-1 text-sm" style={{ color: "var(--muted)" }}>{copy.subtitle}</p>
        </div>
        <div className="flex items-center gap-2">
          {showSearch && (
            <div className="relative">
              <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2" style={{ color: "var(--subtle)" }} />
              <input className="input !pl-9 !py-2 w-48 sm:w-60" placeholder="Search posts…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search posts" />
            </div>
          )}
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => load()} aria-label="Refresh list">
            <RefreshCw size={14} className={loading ? "animate-spin" : ""} /> Refresh
          </button>
        </div>
      </div>

      {notice && (
        <div className="mb-4">
          <Alert kind={notice.kind} onClose={() => setNotice(null)}>{notice.text}</Alert>
        </div>
      )}
      {error && <Alert kind="error" title="Could not load posts">{error}</Alert>}

      {loading ? (
        <PageLoader label="Loading posts" />
      ) : posts.length === 0 && !error ? (
        <div className="card">
          <EmptyState
            icon={view === "drafts" ? <FileText size={22} /> : view === "published" ? <ExternalLink size={22} /> : view === "failed" ? <CircleAlert size={22} /> : <CalendarClock size={22} />}
            title={copy.emptyTitle}
            description={copy.emptyText}
            action={copy.cta ? <Link href="/dashboard/create" className="btn btn-primary"><PenSquare size={15} /> {copy.cta}</Link> : undefined}
          />
        </div>
      ) : (
        <div className="space-y-3">
          {posts.map((p) => (
            <article key={p.id} className="card p-4 sm:p-5">
              <div className="flex flex-col lg:flex-row gap-4">
                <div className="flex-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2 mb-1.5">
                    <StatusBadge status={p.status} />
                    {p.title ? <h2 className="font-semibold truncate">{p.title}</h2> : <h2 className="font-semibold" style={{ color: "var(--muted)" }}>Untitled post</h2>}
                  </div>
                  <p className="text-sm leading-relaxed line-clamp-3 whitespace-pre-wrap" style={{ color: "var(--muted)" }}>
                    {p.base_caption || <span className="italic">No text</span>}
                  </p>
                  <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs" style={{ color: "var(--subtle)" }}>
                    {p.link_url && <span className="truncate max-w-[240px]">🔗 {p.link_url}</span>}
                    {p.media.length > 0 && <span className="inline-flex items-center gap-1"><ImageIcon size={12} /> {p.media.length} media</span>}
                    {p.scheduled_for && <span className="inline-flex items-center gap-1"><Clock size={12} /> {new Date(p.scheduled_for).toLocaleString()}</span>}
                    <span>Updated {new Date(p.updated_at).toLocaleString()}</span>
                  </div>
                </div>
                <div className="flex flex-wrap lg:flex-col gap-2 lg:w-44 shrink-0">
                  {p.status !== "publishing" && (
                    <Link href={`/dashboard/create?postId=${p.id}`} className="btn btn-secondary btn-sm">
                      <PenSquare size={14} /> Edit
                    </Link>
                  )}
                  {(p.status === "scheduled" || p.status === "publishing" || p.destinations.some((d) => d.status === "scheduled" || d.status === "pending")) && (
                    <button type="button" className="btn btn-secondary btn-sm" disabled={busyId === p.id} onClick={() => action(`/api/posts/${p.id}/cancel`, "POST", null, "Schedule cancelled.", p.id)}>
                      {busyId === p.id ? <Spinner /> : <XCircle size={14} />} Cancel schedule
                    </button>
                  )}
                  <ConfirmButton
                    className="btn btn-ghost btn-sm !text-[color:var(--danger)]"
                    title="Delete this post?"
                    description={p.destinations.some((d) => d.status === "published") ? "Published history is kept as cancelled; unpublished destinations are removed." : "This removes the post and its destinations permanently."}
                    onConfirm={() => action(`/api/posts/${p.id}`, "DELETE", null, "Post deleted.", p.id)}
                    disabled={busyId === p.id || p.status === "publishing"}
                  >
                    <Trash2 size={14} /> Delete
                  </ConfirmButton>
                </div>
              </div>

              {/* destination rows */}
              <div className="mt-4 rounded-xl border overflow-hidden" style={{ borderColor: "var(--border)" }}>
                {p.destinations.map((d, i) => (
                  <div key={d.id} className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-3 px-3.5 py-2.5 text-sm" style={{ borderTop: i === 0 ? "none" : "1px solid var(--border)" }}>
                    <div className="flex items-center gap-2.5 min-w-0 sm:w-56 shrink-0">
                      <PlatformBadge platform={d.platform as PlatformId} size={28} iconSize={13} rounded="rounded-lg" />
                      <div className="min-w-0">
                        <p className="font-medium truncate text-[0.82rem]">{d.account_name ?? "Disconnected account"}</p>
                        {d.account_handle && <p className="text-[11px] truncate" style={{ color: "var(--subtle)" }}>{d.account_handle}</p>}
                      </div>
                    </div>
                    <div className="flex-1 min-w-0">
                      <StatusBadge status={d.status} />
                      {d.status === "scheduled" && d.scheduled_for && (
                        <span className="ml-2 text-xs" style={{ color: "var(--muted)" }}>{new Date(d.scheduled_for).toLocaleString()}</span>
                      )}
                      {d.status === "published" && d.published_at && (
                        <span className="ml-2 text-xs" style={{ color: "var(--muted)" }}>{new Date(d.published_at).toLocaleString()}</span>
                      )}
                      {d.error_message && (
                        <p className="mt-1 text-xs break-words" style={{ color: "var(--danger)" }}>
                          {d.error_message}{d.attempt_count > 0 ? ` (after ${d.attempt_count} attempt${d.attempt_count === 1 ? "" : "s"})` : ""}
                        </p>
                      )}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {d.status === "published" && d.external_url && (
                        <a href={d.external_url} target="_blank" rel="noreferrer noopener" className="btn btn-ghost btn-sm">
                          <ExternalLink size={13} /> View
                        </a>
                      )}
                      {(d.status === "failed" || d.status === "cancelled") && (
                        <button type="button" className="btn btn-secondary btn-sm" disabled={busyId === d.id} onClick={() => action(`/api/destinations/${d.id}/retry`, "POST", null, "Retry queued.", d.id)}>
                          {busyId === d.id ? <Spinner /> : <RotateCcw size={13} />} Retry
                        </button>
                      )}
                    </div>
                  </div>
                ))}
                {p.destinations.length === 0 && <p className="px-3.5 py-2.5 text-xs" style={{ color: "var(--subtle)" }}>No destinations selected.</p>}
              </div>
            </article>
          ))}
          {posts.some((p) => p.destinations.some((d) => d.status === "pending" || d.status === "processing")) && (
            <p className="text-xs text-center inline-flex items-center gap-1.5 w-full justify-center" style={{ color: "var(--muted)" }}>
              <Spinner /> Publishing in progress — this list refreshes automatically.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
