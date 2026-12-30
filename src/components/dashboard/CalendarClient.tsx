"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight, CalendarDays, Clock, PenSquare, Send } from "lucide-react";
import { Alert, PageLoader, StatusBadge, EmptyState, Spinner } from "@/components/ui";
import { PlatformBadge } from "@/components/PlatformIcon";
import type { PlatformId } from "@/lib/platforms";

type Post = {
  id: string;
  title: string;
  base_caption: string;
  status: string;
  scheduled_for: string | null;
  published_at: string | null;
  updated_at: string;
  destinations: { id: string; platform: string; status: string; scheduled_for: string | null; published_at: string | null }[];
};

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function dateKey(d: Date) {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function postDate(p: Post): Date {
  const sched = p.destinations.map((d) => d.scheduled_for).filter(Boolean).sort()[0];
  const pub = p.destinations.map((d) => d.published_at).filter(Boolean).sort().reverse()[0];
  return new Date(sched ?? pub ?? p.scheduled_for ?? p.published_at ?? p.updated_at);
}

export function CalendarClient() {
  const [posts, setPosts] = useState<Post[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [cursor, setCursor] = useState(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });
  const [selectedDay, setSelectedDay] = useState<string>(() => dateKey(new Date()));

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const res = await fetch("/api/posts?view=all");
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error ?? "Could not load the calendar.");
      setPosts(json.posts ?? []);
      setError(null);
    } catch (e: any) {
      setError(e?.message ?? "Could not load the calendar.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // refresh while anything is in flight
  useEffect(() => {
    const inFlight = posts.some((p) => p.destinations.some((d) => ["pending", "processing"].includes(d.status)));
    if (!inFlight) return;
    const t = setTimeout(() => load(true), 3000);
    return () => clearTimeout(t);
  }, [posts, load]);

  const byDay = useMemo(() => {
    const map = new Map<string, Post[]>();
    for (const p of posts) {
      if (p.status === "cancelled") continue;
      if (p.destinations.length > 0 && p.destinations.every((d) => d.status === "draft" || d.status === "cancelled") && p.status === "draft") continue;
      const key = dateKey(postDate(p));
      map.set(key, [...(map.get(key) ?? []), p]);
    }
    return map;
  }, [posts]);

  const grid = useMemo(() => {
    const year = cursor.getFullYear();
    const month = cursor.getMonth();
    const first = new Date(year, month, 1);
    const startOffset = (first.getDay() + 6) % 7; // Monday = 0
    const start = new Date(year, month, 1 - startOffset);
    const today = new Date();
    const cells: { date: Date; key: string; inMonth: boolean; isToday: boolean }[] = [];
    for (let i = 0; i < 42; i++) {
      const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
      cells.push({ date: d, key: dateKey(d), inMonth: d.getMonth() === month, isToday: dateKey(d) === dateKey(today) });
    }
    return cells;
  }, [cursor]);

  const selectedPosts = byDay.get(selectedDay) ?? [];
  const monthLabel = cursor.toLocaleDateString(undefined, { month: "long", year: "numeric" });
  const todayKey = dateKey(new Date());

  if (loading) return <PageLoader label="Loading calendar" />;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-[family-name:var(--font-display)] text-2xl sm:text-3xl font-bold tracking-tight">Content Calendar</h1>
          <p className="mt-1 text-sm" style={{ color: "var(--muted)" }}>Scheduled and published posts by day, in your local time zone ({Intl.DateTimeFormat().resolvedOptions().timeZone}).</p>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => { const n = new Date(); setCursor(new Date(n.getFullYear(), n.getMonth(), 1)); setSelectedDay(dateKey(n)); }}>Today</button>
          <Link href="/dashboard/create" className="btn btn-primary btn-sm"><PenSquare size={14} /> New post</Link>
        </div>
      </div>

      {error && <Alert kind="error">{error}</Alert>}

      <div className="grid xl:grid-cols-[1fr_340px] gap-5 items-start">
        <section className="card p-4 sm:p-5">
          <div className="flex items-center justify-between mb-4">
            <button type="button" className="btn btn-ghost btn-sm !p-2" onClick={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() - 1, 1))} aria-label="Previous month"><ChevronLeft size={18} /></button>
            <h2 className="font-[family-name:var(--font-display)] text-lg font-semibold">{monthLabel}</h2>
            <button type="button" className="btn btn-ghost btn-sm !p-2" onClick={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1))} aria-label="Next month"><ChevronRight size={18} /></button>
          </div>

          <div className="grid grid-cols-7 gap-1.5 mb-1.5">
            {WEEKDAYS.map((d) => (
              <div key={d} className="text-center text-[11px] font-semibold uppercase tracking-wider py-1" style={{ color: "var(--subtle)" }}>{d}</div>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-1.5">
            {grid.map((cell) => {
              const dayPosts = byDay.get(cell.key) ?? [];
              const isSelected = selectedDay === cell.key;
              return (
                <button
                  key={cell.key}
                  type="button"
                  onClick={() => setSelectedDay(cell.key)}
                  className="rounded-xl border p-1.5 sm:p-2 min-h-[74px] sm:min-h-[92px] text-left flex flex-col gap-1 transition-colors"
                  style={{
                    borderColor: isSelected ? "var(--primary)" : cell.isToday ? "color-mix(in srgb, var(--primary) 45%, transparent)" : "var(--border)",
                    background: isSelected ? "color-mix(in srgb, var(--primary) 10%, transparent)" : cell.inMonth ? "var(--surface)" : "color-mix(in srgb, var(--surface-2) 50%, transparent)",
                    opacity: cell.inMonth ? 1 : 0.55,
                  }}
                  aria-label={`${cell.date.toLocaleDateString()} — ${dayPosts.length} post${dayPosts.length === 1 ? "" : "s"}`}
                  aria-pressed={isSelected}
                >
                  <span className={`text-xs font-semibold w-5 h-5 rounded-md flex items-center justify-center`} style={{ background: cell.isToday ? "var(--primary)" : "transparent", color: cell.isToday ? "#fff" : cell.inMonth ? "var(--fg)" : "var(--subtle)" }}>
                    {cell.date.getDate()}
                  </span>
                  <div className="flex flex-wrap gap-0.5">
                    {dayPosts.slice(0, 4).map((p) => (
                      <span key={p.id} className="relative">
                        <PlatformBadge platform={(p.destinations[0]?.platform ?? "bluesky") as PlatformId} size={18} iconSize={9} rounded="rounded" />
                      </span>
                    ))}
                  </div>
                  {dayPosts.length > 0 && (
                    <span className="mt-auto text-[10px] font-medium truncate hidden sm:block" style={{ color: "var(--muted)" }}>
                      {dayPosts.length} post{dayPosts.length === 1 ? "" : "s"}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs" style={{ color: "var(--muted)" }}>
            <span className="inline-flex items-center gap-1.5"><Clock size={12} style={{ color: "var(--primary)" }} /> Scheduled</span>
            <span className="inline-flex items-center gap-1.5"><Send size={12} style={{ color: "var(--success)" }} /> Published</span>
            <span>Icons show the first destination platform. Click a day to see its posts.</span>
          </div>
        </section>

        <aside className="card p-5 xl:sticky xl:top-20">
          <h2 className="font-[family-name:var(--font-display)] font-semibold inline-flex items-center gap-2">
            <CalendarDays size={17} style={{ color: "var(--primary)" }} />
            {new Date(selectedDay + "T00:00:00").toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })}
          </h2>
          {selectedDay === todayKey && <p className="text-xs mt-0.5" style={{ color: "var(--subtle)" }}>Today</p>}
          {selectedPosts.length === 0 ? (
            <div className="mt-3">
              <EmptyState icon={<CalendarDays size={20} />} title="Nothing on this day" description="Select another day, or schedule a post for this date." action={<Link href="/dashboard/create" className="btn btn-secondary btn-sm">Schedule a post</Link>} />
            </div>
          ) : (
            <ul className="mt-4 space-y-3">
              {selectedPosts.map((p) => {
                const d = postDate(p);
                return (
                  <li key={p.id} className="rounded-xl border p-3.5" style={{ borderColor: "var(--border)" }}>
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-sm font-semibold leading-snug">{p.title || p.base_caption.slice(0, 60) || "Untitled post"}</p>
                      <StatusBadge status={p.status} />
                    </div>
                    <p className="mt-1 text-xs" style={{ color: "var(--muted)" }}>
                      {d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })}{p.status === "scheduled" ? " · scheduled" : p.status === "published" ? " · published" : ""}
                    </p>
                    <div className="mt-2.5 space-y-1.5">
                      {p.destinations.map((dd) => (
                        <div key={dd.id} className="flex items-center gap-2 text-xs">
                          <PlatformBadge platform={dd.platform as PlatformId} size={20} iconSize={10} rounded="rounded-md" />
                          <StatusBadge status={dd.status} />
                        </div>
                      ))}
                    </div>
                    <div className="mt-3 flex gap-2">
                      <Link href={`/dashboard/create?postId=${p.id}`} className="btn btn-secondary btn-sm"><PenSquare size={12} /> Edit</Link>
                      <Link href="/dashboard/scheduled" className="btn btn-ghost btn-sm">Queue</Link>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          {selectedPosts.length > 0 && (
            <p className="mt-3 text-[11px] inline-flex items-center gap-1.5" style={{ color: "var(--subtle)" }}><Spinner className="!hidden" /> Times are shown in your local time zone.</p>
          )}
        </aside>
      </div>
    </div>
  );
}
