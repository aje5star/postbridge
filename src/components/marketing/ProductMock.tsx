import { PlatformBadge } from "@/components/PlatformIcon";
import type { PlatformId } from "@/lib/platforms";
import { CheckCircle2, Clock, Send, Sparkles, ImageIcon } from "lucide-react";

const SELECTED: PlatformId[] = ["instagram", "x", "linkedin", "threads", "facebook", "bluesky"];

export function ProductMock() {
  return (
    <div className="relative">
      <div className="absolute -inset-6 rounded-[2rem] opacity-60 blur-3xl pointer-events-none" style={{ background: "radial-gradient(60% 60% at 30% 30%, rgba(79,125,255,.5), transparent 70%), radial-gradient(50% 50% at 80% 70%, rgba(124,92,255,.45), transparent 70%)" }} />
      <div className="card-solid relative overflow-hidden" style={{ boxShadow: "0 40px 100px -40px rgba(0,0,0,.7)" }}>
        {/* window bar */}
        <div className="flex items-center gap-2 px-4 py-3 border-b" style={{ borderColor: "var(--border)", background: "var(--surface-2)" }}>
          <span className="w-2.5 h-2.5 rounded-full bg-[#fb7185]" />
          <span className="w-2.5 h-2.5 rounded-full bg-[#fbbf24]" />
          <span className="w-2.5 h-2.5 rounded-full bg-[#34d399]" />
          <span className="ml-3 text-xs font-medium" style={{ color: "var(--muted)" }}>postbridge — Create Post</span>
          <span className="ml-auto badge badge-violet"><Sparkles size={11} /> Pro composer</span>
        </div>
        <div className="p-4 sm:p-5 grid gap-4">
          {/* caption box */}
          <div className="rounded-xl border p-4" style={{ borderColor: "var(--border)", background: "var(--surface)" }}>
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-semibold" style={{ color: "var(--muted)" }}>Master caption</span>
              <span className="text-[11px]" style={{ color: "var(--subtle)" }}>Edit once · tailor per platform</span>
            </div>
            <p className="text-sm leading-relaxed">
              Launch day is here! Our new autumn collection is live. Free shipping on every order this week only. #newdrop #autumn #design
            </p>
            <div className="mt-3 flex items-center gap-2 flex-wrap">
              <span className="chip"><ImageIcon size={12} /> autumn-hero.jpg</span>
              <span className="chip">https://shop.example.com/autumn</span>
            </div>
          </div>

          {/* selected platforms */}
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div className="flex items-center gap-2">
              {SELECTED.map((p) => (
                <span key={p} className="ring-2 ring-offset-0 rounded-xl" style={{ boxShadow: "0 0 0 2px color-mix(in srgb, var(--primary) 60%, transparent)" }}>
                  <PlatformBadge platform={p} size={36} iconSize={16} />
                </span>
              ))}
              <span className="text-xs ml-1" style={{ color: "var(--muted)" }}>6 destinations</span>
            </div>
            <span className="btn btn-primary btn-sm pointer-events-none"><Send size={13} /> Publish now</span>
          </div>

          {/* destination status */}
          <div className="rounded-xl border overflow-hidden" style={{ borderColor: "var(--border)" }}>
            {[
              { p: "x" as PlatformId, name: "X · @postbridge", status: "Published", time: "just now", ok: true, pending: false },
              { p: "linkedin" as PlatformId, name: "LinkedIn · PostBridge", status: "Published", time: "just now", ok: true, pending: false },
              { p: "instagram" as PlatformId, name: "Instagram · @postbridge", status: "Processing media", time: "in progress", ok: false, pending: true },
              { p: "threads" as PlatformId, name: "Threads · @postbridge", status: "Scheduled", time: "Today, 18:30", ok: false, pending: false },
            ].map((row, i) => (
              <div key={row.p} className="flex items-center gap-3 px-3.5 py-2.5 text-sm" style={{ borderTop: i === 0 ? "none" : "1px solid var(--border)", background: i % 2 ? "color-mix(in srgb, var(--surface-2) 50%, transparent)" : "transparent" }}>
                <PlatformBadge platform={row.p} size={28} iconSize={13} rounded="rounded-lg" />
                <span className="font-medium truncate flex-1">{row.name}</span>
                <span className={`badge ${row.ok ? "badge-green" : row.pending ? "badge-amber" : "badge-violet"} !hidden sm:!inline-flex`}>
                  {row.ok ? <CheckCircle2 size={11} /> : row.pending ? <span className="spinner !w-2.5 !h-2.5" /> : <Clock size={11} />}
                  {row.status}
                </span>
                <span className="text-xs w-24 text-right shrink-0" style={{ color: "var(--subtle)" }}>{row.time}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* floating chips */}
      <div className="hidden lg:flex card-solid items-center gap-2.5 px-3.5 py-2.5 absolute -bottom-12 left-2 animate-float" style={{ boxShadow: "var(--shadow-glow)" }}>
        <span className="badge badge-green !rounded-lg"><CheckCircle2 size={12} /> Confirmed</span>
        <span className="text-xs font-medium">Only real IDs count</span>
      </div>
      <div className="hidden lg:flex card-solid items-center gap-2.5 px-3.5 py-2.5 absolute -bottom-12 right-2 animate-float" style={{ animationDelay: "1.2s", boxShadow: "var(--shadow-glow)" }}>
        <span className="badge badge-blue !rounded-lg"><Clock size={12} /> Queue</span>
        <span className="text-xs font-medium">Server-side scheduler</span>
      </div>
    </div>
  );
}
