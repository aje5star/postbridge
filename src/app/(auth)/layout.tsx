import Link from "next/link";
import { ShieldCheck, Layers, CalendarClock, Check } from "lucide-react";
import { Logo } from "@/components/Logo";
import { PlatformBadge } from "@/components/PlatformIcon";
import { PLATFORM_IDS } from "@/lib/platforms";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen grid lg:grid-cols-[1.05fr_1fr]">
      <aside className="relative hidden lg:flex flex-col justify-between p-10 xl:p-14 overflow-hidden text-white" style={{ background: "linear-gradient(160deg, #0a1236 0%, #141a4d 45%, #2a1a6e 100%)" }}>
        <div className="absolute inset-0 opacity-30" style={{ backgroundImage: "radial-gradient(circle at 20% 20%, #7c5cff 0, transparent 40%), radial-gradient(circle at 80% 70%, #22d3ee 0, transparent 38%)" }} />
        <div className="absolute inset-0 grid-lines opacity-40" />
        <div className="relative">
          <Logo />
        </div>
        <div className="relative max-w-md">
          <div className="flex flex-wrap gap-2.5 mb-8">
            {PLATFORM_IDS.map((p) => (
              <span key={p} className="ring-1 ring-white/15 rounded-xl bg-white/5 p-1">
                <PlatformBadge platform={p} size={34} iconSize={15} />
              </span>
            ))}
          </div>
          <h2 className="font-[family-name:var(--font-display)] text-3xl xl:text-4xl font-bold tracking-tight leading-tight">
            One post. Every platform. One place.
          </h2>
          <p className="mt-4 text-white/70 leading-relaxed">
            Write once, tailor for each network, and publish with an honest queue that only reports success when the platform confirms it.
          </p>
          <ul className="mt-8 space-y-3 text-sm text-white/85">
            {[
              { icon: Layers, text: "Independent content version for every destination" },
              { icon: CalendarClock, text: "Server-side scheduling with retries and logs" },
              { icon: ShieldCheck, text: "Encrypted tokens and private workspaces" },
            ].map((f) => (
              <li key={f.text} className="flex items-center gap-3">
                <span className="w-8 h-8 rounded-lg bg-white/10 flex items-center justify-center"><f.icon size={16} /></span>
                {f.text}
              </li>
            ))}
          </ul>
        </div>
        <div className="relative flex items-center gap-2 text-xs text-white/50">
          <Check size={13} /> Free plan · No credit card required
        </div>
      </aside>
      <main className="flex flex-col min-h-screen">
        <div className="lg:hidden px-5 py-4 border-b" style={{ borderColor: "var(--border)" }}>
          <Logo />
        </div>
        <div className="flex-1 flex items-center justify-center px-4 sm:px-8 py-10">
          <div className="w-full max-w-md animate-fade-up">{children}</div>
        </div>
        <div className="px-5 pb-6 text-center text-xs flex justify-center gap-4" style={{ color: "var(--subtle)" }}>
          <Link href="/" className="hover:underline">Home</Link>
          <Link href="/privacy" className="hover:underline">Privacy</Link>
          <Link href="/terms" className="hover:underline">Terms</Link>
          <Link href="/contact" className="hover:underline">Contact</Link>
        </div>
      </main>
    </div>
  );
}
