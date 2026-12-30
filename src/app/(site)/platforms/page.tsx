import Link from "next/link";
import { ArrowRight, Image as ImageIcon, Video, Link2, Type, KeyRound, ShieldCheck, Info } from "lucide-react";
import { PlatformBadge } from "@/components/PlatformIcon";
import { PLATFORM_LIST } from "@/lib/platforms";

export const metadata = { title: "Supported Platforms" };

export default function PlatformsPage() {
  return (
    <div>
      <section className="relative overflow-hidden">
        <div className="absolute inset-0 bg-canvas -z-10" />
        <div className="absolute inset-0 grid-lines -z-10 opacity-50" />
        <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8 pt-16 pb-10 text-center">
          <span className="badge badge-violet">Supported Platforms</span>
          <h1 className="mt-5 font-[family-name:var(--font-display)] text-4xl sm:text-5xl font-bold tracking-tight">Twelve networks, each with its own adapter</h1>
          <p className="mt-5 text-lg" style={{ color: "var(--muted)" }}>
            The rules below come from the live platform catalog used by the composer and the publishing worker. Availability of an OAuth connection depends on the platform's app credentials being configured on the server.
          </p>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 pb-8">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {PLATFORM_LIST.map((p) => {
            const images = p.imageMimeTypes.map((m) => m.split("/")[1].toUpperCase());
            const videos = p.videoMimeTypes.map((m) => m.split("/")[1].toUpperCase());
            return (
              <article key={p.id} className="card card-hover p-5 flex flex-col">
                <div className="flex items-center gap-3">
                  <PlatformBadge platform={p.id} size={44} iconSize={20} />
                  <div className="min-w-0">
                    <h2 className="font-semibold leading-tight">{p.name}</h2>
                    <p className="text-xs" style={{ color: "var(--subtle)" }}>{p.category}</p>
                  </div>
                  <span className={`badge ml-auto ${p.connectionMethod === "oauth" ? "badge-blue" : "badge-violet"}`}>
                    {p.connectionMethod === "oauth" ? <ShieldCheck size={11} /> : <KeyRound size={11} />}
                    {p.connectionMethod === "oauth" ? "OAuth" : "App login"}
                  </span>
                </div>
                <p className="mt-3 text-sm leading-relaxed" style={{ color: "var(--muted)" }}>{p.description}</p>
                <dl className="mt-4 space-y-2 text-xs">
                  <div className="flex items-center gap-2">
                    <dt className="inline-flex items-center gap-1.5 w-24 shrink-0" style={{ color: "var(--subtle)" }}><Type size={12} /> Text</dt>
                    <dd>{p.charLimit.toLocaleString()} characters{p.requiresTitle ? ` · title required (${p.titleLimit})` : ""}</dd>
                  </div>
                  <div className="flex items-center gap-2">
                    <dt className="inline-flex items-center gap-1.5 w-24 shrink-0" style={{ color: "var(--subtle)" }}><ImageIcon size={12} /> Images</dt>
                    <dd>{p.supportsImages ? `${images.join(", ")} · up to ${p.maxImageMb} MB · ${p.maxMedia} per post` : "Not supported by this adapter"}</dd>
                  </div>
                  <div className="flex items-center gap-2">
                    <dt className="inline-flex items-center gap-1.5 w-24 shrink-0" style={{ color: "var(--subtle)" }}><Video size={12} /> Video</dt>
                    <dd>{p.supportsVideo ? `${videos.join(", ")} · up to ${p.maxVideoMb} MB` : "Not supported by this adapter"}</dd>
                  </div>
                  <div className="flex items-center gap-2">
                    <dt className="inline-flex items-center gap-1.5 w-24 shrink-0" style={{ color: "var(--subtle)" }}><Link2 size={12} /> Link</dt>
                    <dd>{p.supportsLink ? "Link supported or appended to text" : "Included in text where the platform allows"}{p.requiresMedia ? " · media required" : ""}</dd>
                  </div>
                </dl>
                <a href={p.docsUrl} target="_blank" rel="noreferrer noopener" className="mt-4 text-xs underline" style={{ color: "var(--primary)" }}>
                  Platform API documentation
                </a>
              </article>
            );
          })}
        </div>
      </section>

      <section className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8 py-10">
        <div className="card p-6 flex gap-3.5">
          <Info size={18} className="shrink-0 mt-0.5" style={{ color: "var(--primary)" }} />
          <div className="text-sm leading-relaxed" style={{ color: "var(--muted)" }}>
            <p className="font-semibold" style={{ color: "var(--fg)" }}>About honesty in connection status</p>
            <p className="mt-1">
              PostBridge never shows a platform as connected unless you completed that platform&apos;s authorization and the account was verified against the live API. When a network&apos;s credentials are missing on the server, its card in Social Accounts shows “Setup required” with the exact configuration keys it needs. Some platforms (for example Medium, whose public API is being retired) may also refuse new tokens at the provider side.
            </p>
          </div>
        </div>
        <div className="text-center mt-8">
          <Link href="/register" className="btn btn-primary btn-lg">Create your free workspace <ArrowRight size={16} /></Link>
        </div>
      </section>
    </div>
  );
}
