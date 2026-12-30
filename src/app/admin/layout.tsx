import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { Logo } from "@/components/Logo";
import { ShieldCheck, ArrowLeft } from "lucide-react";
import { AdminLogout } from "@/components/admin/AdminLogout";

export const dynamic = "force-dynamic";
export const metadata = { title: "Admin console" };

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const auth = await requireAdmin();
  return (
    <div className="min-h-screen" style={{ background: "var(--bg)" }}>
      <header className="sticky top-0 z-30 border-b" style={{ borderColor: "var(--border)", background: "color-mix(in srgb, var(--bg) 88%, transparent)", backdropFilter: "blur(14px)" }}>
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center gap-3">
          <Logo href="/dashboard" />
          <span className="badge badge-violet"><ShieldCheck size={11} /> Admin console</span>
          <div className="ml-auto flex items-center gap-2">
            <span className="hidden sm:block text-xs" style={{ color: "var(--muted)" }}>{auth.user.email}</span>
            <Link href="/dashboard" className="btn btn-secondary btn-sm"><ArrowLeft size={13} /> Dashboard</Link>
            <AdminLogout />
          </div>
        </div>
      </header>
      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-8">{children}</main>
    </div>
  );
}
