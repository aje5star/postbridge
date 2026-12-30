"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { LogIn, Eye, EyeOff, MailWarning } from "lucide-react";
import { Alert, Spinner } from "@/components/ui";

export function LoginForm({ next, registered }: { next: string; registered?: boolean }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [unverified, setUnverified] = useState(false);
  const [resendState, setResendState] = useState<{ loading: boolean; message?: string; link?: string }>({ loading: false });

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setUnverified(false);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "Login failed. Please try again.");
        if (data.code === "email_not_verified") setUnverified(true);
        setLoading(false);
        return;
      }
      router.push(data.redirectTo ?? next);
      router.refresh();
    } catch {
      setError("Network error. Check your connection and try again.");
      setLoading(false);
    }
  }

  async function resend() {
    setResendState({ loading: true });
    try {
      const res = await fetch("/api/auth/resend-verification", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email }) });
      const data = await res.json().catch(() => ({}));
      setResendState({ loading: false, message: data.message ?? data.error, link: data.verificationPath ? `${window.location.origin}${data.verificationPath}` : undefined });
    } catch {
      setResendState({ loading: false, message: "Network error. Try again." });
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4" noValidate>
      {registered && !error && <Alert kind="success">Email verified. Log in with your new account.</Alert>}
      {error && (
        <Alert kind="error" action={unverified ? <button type="button" onClick={resend} className="btn btn-secondary btn-sm" disabled={resendState.loading}>{resendState.loading ? <Spinner /> : <MailWarning size={14} />} Resend verification email</button> : undefined}>
          {error}
          {resendState.message && <div className="mt-2 text-xs">{resendState.message}{resendState.link && <div className="mt-1 break-all"><a className="underline" href={resendState.link}>{resendState.link}</a></div>}</div>}
        </Alert>
      )}
      <div>
        <label className="label" htmlFor="login-email">Email address</label>
        <input id="login-email" className="input" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
      </div>
      <div>
        <div className="flex items-center justify-between mb-1.5">
          <label className="label !mb-0" htmlFor="login-password">Password</label>
          <Link href="/forgot-password" className="text-xs font-medium underline" style={{ color: "var(--primary)" }}>Forgot password?</Link>
        </div>
        <div className="relative">
          <input id="login-password" className="input pr-11" type={show ? "text" : "password"} autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Your password" />
          <button type="button" onClick={() => setShow((v) => !v)} className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded-lg" style={{ color: "var(--muted)" }} aria-label={show ? "Hide password" : "Show password"}>
            {show ? <EyeOff size={16} /> : <Eye size={16} />}
          </button>
        </div>
      </div>
      <button type="submit" className="btn btn-primary btn-lg w-full" disabled={loading}>
        {loading ? <Spinner /> : <LogIn size={16} />}
        {loading ? "Logging in…" : "Log in"}
      </button>
    </form>
  );
}
