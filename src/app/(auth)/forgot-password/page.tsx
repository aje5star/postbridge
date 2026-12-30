"use client";

import { useState } from "react";
import Link from "next/link";
import { KeyRound } from "lucide-react";
import { Alert, Spinner } from "@/components/ui";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<{ message: string; resetPath?: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/forgot-password", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) setError(data.error ?? "Request failed. Try again.");
      else setResult({ message: data.message, resetPath: data.resetPath });
    } catch {
      setError("Network error. Try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div>
      <h1 className="font-[family-name:var(--font-display)] text-3xl font-bold tracking-tight">Reset your password</h1>
      <p className="mt-2 text-sm" style={{ color: "var(--muted)" }}>Enter your email address and we will send you a link to choose a new password.</p>
      {result ? (
        <div className="mt-7 space-y-4">
          <Alert kind="success">{result.message}</Alert>
          {result.resetPath && (
            <div className="rounded-xl border p-4 space-y-2" style={{ borderColor: "var(--border)", background: "var(--surface-2)" }}>
              <p className="text-xs font-semibold uppercase tracking-wider" style={{ color: "var(--subtle)" }}>Email delivery is not configured — development link</p>
              <Link href={result.resetPath} className="btn btn-primary btn-sm">Open reset link</Link>
            </div>
          )}
          <Link href="/login" className="btn btn-secondary w-full">Back to login</Link>
        </div>
      ) : (
        <form onSubmit={onSubmit} className="mt-7 space-y-4" noValidate>
          {error && <Alert kind="error">{error}</Alert>}
          <div>
            <label className="label" htmlFor="fp-email">Email address</label>
            <input id="fp-email" className="input" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
          </div>
          <button type="submit" className="btn btn-primary btn-lg w-full" disabled={loading}>
            {loading ? <Spinner /> : <KeyRound size={16} />}
            {loading ? "Sending…" : "Send reset link"}
          </button>
          <p className="text-sm text-center" style={{ color: "var(--muted)" }}>
            Remembered it? <Link href="/login" className="font-semibold underline" style={{ color: "var(--primary)" }}>Back to login</Link>
          </p>
        </form>
      )}
    </div>
  );
}
