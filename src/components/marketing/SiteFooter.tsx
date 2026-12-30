import Link from "next/link";
import { Logo } from "@/components/Logo";

const COLUMNS = [
  {
    title: "Product",
    links: [
      { href: "/features", label: "Features" },
      { href: "/how-it-works", label: "How It Works" },
      { href: "/platforms", label: "Supported Platforms" },
      { href: "/pricing", label: "Pricing" },
    ],
  },
  {
    title: "Account",
    links: [
      { href: "/register", label: "Create account" },
      { href: "/login", label: "Log in" },
      { href: "/forgot-password", label: "Reset password" },
      { href: "/contact", label: "Contact support" },
    ],
  },
  {
    title: "Legal",
    links: [
      { href: "/privacy", label: "Privacy Policy" },
      { href: "/terms", label: "Terms of Service" },
    ],
  },
];

export function SiteFooter() {
  return (
    <footer className="mt-24 border-t" style={{ borderColor: "var(--border)", background: "color-mix(in srgb, var(--bg-2) 60%, transparent)" }}>
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-12">
        <div className="grid gap-10 md:grid-cols-[1.4fr_repeat(3,1fr)]">
          <div>
            <Logo />
            <p className="mt-4 text-sm max-w-xs leading-relaxed" style={{ color: "var(--muted)" }}>
              One post. Every platform. One place. Write once, tailor for each network, and publish with confidence.
            </p>
          </div>
          {COLUMNS.map((col) => (
            <div key={col.title}>
              <p className="text-xs font-semibold uppercase tracking-widest mb-3" style={{ color: "var(--subtle)" }}>
                {col.title}
              </p>
              <ul className="space-y-2">
                {col.links.map((l) => (
                  <li key={l.href}>
                    <Link href={l.href} className="text-sm transition-colors hover:text-[color:var(--fg)]" style={{ color: "var(--muted)" }}>
                      {l.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        <div className="mt-10 pt-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs" style={{ borderTop: "1px solid var(--border)", color: "var(--subtle)" }}>
          <p>© {new Date().getFullYear()} PostBridge. All rights reserved.</p>
          <p>Built for creators, marketers and small teams.</p>
        </div>
      </div>
    </footer>
  );
}
