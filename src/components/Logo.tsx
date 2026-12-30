import Link from "next/link";

export function LogoMark({ size = 34 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id="pb-logo-a" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#4f7dff" />
          <stop offset="1" stopColor="#7c5cff" />
        </linearGradient>
        <linearGradient id="pb-logo-b" x1="1" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#7c5cff" />
          <stop offset="1" stopColor="#22d3ee" />
        </linearGradient>
      </defs>
      <rect x="1" y="1" width="62" height="62" rx="17" fill="#0a1029" stroke="rgba(148,163,255,.28)" />
      <path d="M17 45c0-13 8.5-21.5 21-21.5h9" fill="none" stroke="url(#pb-logo-a)" strokeWidth="4.5" strokeLinecap="round" />
      <path d="M47 45c0-13-8.5-21.5-21-21.5h-9" fill="none" stroke="url(#pb-logo-b)" strokeWidth="4.5" strokeLinecap="round" opacity=".65" />
      <circle cx="16" cy="45" r="5.5" fill="#4f7dff" />
      <circle cx="48" cy="45" r="5.5" fill="#7c5cff" />
      <circle cx="32" cy="23.5" r="6.5" fill="#fff" />
      <circle cx="32" cy="23.5" r="2.4" fill="#4f7dff" />
    </svg>
  );
}

export function Logo({ href = "/", compact = false }: { href?: string; compact?: boolean }) {
  return (
    <Link href={href} className="inline-flex items-center gap-2.5 group" aria-label="PostBridge home">
      <span className="transition-transform duration-300 group-hover:scale-105">
        <LogoMark size={34} />
      </span>
      {!compact && (
        <span className="font-[family-name:var(--font-display)] text-[1.15rem] font-bold tracking-tight leading-none">
          Post<span className="text-gradient">Bridge</span>
        </span>
      )}
    </Link>
  );
}
