import { redirect } from "next/navigation";
import Link from "next/link";
import { getAuth } from "@/lib/auth";
import { LoginForm } from "./LoginForm";

export const metadata = { title: "Log in" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; registered?: string }> }) {
  const auth = await getAuth();
  const sp = await searchParams;
  if (auth) redirect(sp.next && sp.next.startsWith("/") ? sp.next : "/dashboard");
  return (
    <div>
      <h1 className="font-[family-name:var(--font-display)] text-3xl font-bold tracking-tight">Welcome back</h1>
      <p className="mt-2 text-sm" style={{ color: "var(--muted)" }}>
        Log in to manage your social accounts, drafts and scheduled posts.
      </p>
      <div className="mt-7">
        <LoginForm next={sp.next && sp.next.startsWith("/") ? sp.next : "/dashboard"} registered={sp.registered === "1"} />
      </div>
      <p className="mt-6 text-sm text-center" style={{ color: "var(--muted)" }}>
        New to PostBridge?{" "}
        <Link href="/register" className="font-semibold underline" style={{ color: "var(--primary)" }}>Create a free account</Link>
      </p>
    </div>
  );
}
