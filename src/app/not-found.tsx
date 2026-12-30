import Link from "next/link";
import { LogoMark } from "@/components/Logo";

export default function NotFound() {
  return (
    <div className="min-h-screen bg-canvas flex flex-col items-center justify-center px-6 text-center">
      <LogoMark size={52} />
      <p className="mt-6 badge badge-violet">404</p>
      <h1 className="mt-4 font-[family-name:var(--font-display)] text-3xl sm:text-4xl font-bold tracking-tight">This page took a different bridge</h1>
      <p className="mt-3 max-w-md text-sm" style={{ color: "var(--muted)" }}>
        The page you are looking for does not exist, or it belongs to a workspace you cannot access.
      </p>
      <div className="mt-7 flex flex-col sm:flex-row gap-3">
        <Link href="/" className="btn btn-primary">Back to home</Link>
        <Link href="/dashboard" className="btn btn-secondary">Open dashboard</Link>
      </div>
    </div>
  );
}
