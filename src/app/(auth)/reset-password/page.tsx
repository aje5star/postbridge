"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ShieldCheck } from "lucide-react";
import { Alert, Spinner } from "@/components/ui";

function ResetForm() {
  const params = useSearchParams();
  const router = useRouter();
  const token = params.get("token") ?? "";
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (password !== confirm) {
      setError("Passwords do not match.");
      return;
    }
    setLoading(true);
    try {
      const res = await fetch("/api/auth/reset-password", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token, password }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "Reset failed. The link may have expired.");
        setLoading(false);
        return;
      }
      setDone(true);
      setTimeout(() => router.push("/login"), 1400);
    } catch {
      setError("Network error. Try again.");
      setLoading(false);
    }
  }

  if (!token) {
    return (
      <div className="space-y-4">
        <Alert kind="error">This reset link is missing its token. Request a new link.</Alert>
        <Link href="/forgot-password" className="btn btn-primary w-full">Request a new link</Link>
      </div>
    );
  }
  if (done) {
    return (
      <div className="space-y-4">
        <Alert kind="success" title="Password updated">You are being redirected to the login page.</Alert>
        <Link href="/login" className="btn btn-primary w-full">Go to login now</Link>
      </div>
    );
  }
  return (
    <form onSubmit={onSubmit} className="mt-7 space-y-4" noValidate>
      {error && <Alert kind="error">{error}</Alert>}
      <div>
        <label className="label" htmlFor="rp-pw">New password</label>
        <input id="rp-pw" className="input" type="password" required autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="At least 8 characters with a number" />
      </div>
      <div>
        <label className="label" htmlFor="rp-confirm">Confirm new password</label>
        <input id="rp-confirm" className="input" type="password" required autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} placeholder="Repeat the password" />
      </div>
      <button type="submit" className="btn btn-primary btn-lg w-full" disabled={loading}>
        {loading ? <Spinner /> : <ShieldCheck size={16} />}
        {loading ? "Updating…" : "Update password"}
      </button>
    </form>
  );
}

export default function ResetPasswordPage() {
  return (
    <div>
      <h1 className="font-[family-name:var(--font-display)] text-3xl font-bold tracking-tight">Choose a new password</h1>
      <p className="mt-2 text-sm" style={{ color: "var(--muted)" }}>Your other sessions will be signed out after the change.</p>
      <Suspense fallback={<div className="mt-8"><Spinner /></div>}>
        <ResetForm />
      </Suspense>
    </div>
  );
}
