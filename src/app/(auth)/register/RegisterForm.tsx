"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { UserPlus, Eye, EyeOff, MailCheck, ArrowRight, RotateCw } from "lucide-react";
import { Alert, Spinner } from "@/components/ui";

function passwordHints(pw: string) {
  return [
    { ok: pw.length >= 8, label: "At least 8 characters" },
    { ok: /[a-zA-Z]/.test(pw), label: "Contains a letter" },
    { ok: /[0-9]/.test(pw), label: "Contains a number" },
  ];
}

export function RegisterForm({ defaultPlan }: { defaultPlan?: string }) {
  const router = useRouter();
  const [form, setForm] = useState({ fullName: "", email: "", password: "", workspaceName: "", acceptTerms: false, website: "" });
  const [show, setShow] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ message: string; verificationPath: string | null; delivery: string; email: string; promoEndsAt: string | null } | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [verified, setVerified] = useState(false);
  const hints = passwordHints(form.password);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!form.acceptTerms) {
      setError("You must accept the Terms of Service and Privacy Policy.");
      return;
    }
    setLoading(true);
    try {
      const res = await fetch("/api/auth/register", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(form) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "Registration failed. Please try again.");
        setLoading(false);
        return;
      }
      setLoading(false);
      setDone({ message: data.message, verificationPath: data.verificationPath ?? null, delivery: data.emailDelivery, email: inputEmail(form.email), promoEndsAt: data.earlyAccess?.granted ? data.earlyAccess.endsAt ?? null : null });
    } catch {
      setError("Network error. Check your connection and try again.");
      setLoading(false);
    }
  }

  function inputEmail(v: string) {
    return v.trim().toLowerCase();
  }

  async function verifyNow() {
    if (!done?.verificationPath) return;
    const token = new URLSearchParams(done.verificationPath.split("?")[1] ?? "").get("token");
    if (!token) return;
    setVerifying(true);
    try {
      const res = await fetch("/api/auth/verify-email", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token }) });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setVerified(true);
        setTimeout(() => {
          router.push("/login?registered=1");
          router.refresh();
        }, 900);
      } else {
        setError(data.error ?? "Verification failed.");
      }
    } finally {
      setVerifying(false);
    }
  }

  if (done) {
    return (
      <div className="space-y-4 animate-fade-in">
        <div className="w-12 h-12 rounded-2xl brand-gradient text-white flex items-center justify-center">
          <MailCheck size={22} />
        </div>
        <h2 className="font-[family-name:var(--font-display)] text-2xl font-bold tracking-tight">Check your inbox</h2>
        {done.promoEndsAt && (
          <Alert kind="success" title="Early access: Pro is free for 2 months">
            Your workspace has the Pro plan free until {new Date(done.promoEndsAt).toLocaleDateString()}. No card is needed, and nothing is charged after that.
          </Alert>
        )}
        <Alert kind={done.delivery === "smtp" ? "success" : "info"} title={done.delivery === "smtp" ? "Verification email sent" : "Email delivery is not configured on this server"}>
          {done.message}
        </Alert>
        <p className="text-sm" style={{ color: "var(--muted)" }}>
          We sent a verification link to <strong style={{ color: "var(--fg)" }}>{done.email}</strong>. The link expires in 24 hours.
        </p>
        {done.verificationPath && (
          <div className="rounded-xl border p-4 space-y-3" style={{ borderColor: "var(--border)", background: "var(--surface-2)" }}>
            <p className="text-xs font-semibold uppercase tracking-wider" style={{ color: "var(--subtle)" }}>Development verification link</p>
            <p className="text-xs break-all mono" style={{ color: "var(--muted)" }}>{done.verificationPath}</p>
            {error && <Alert kind="error">{error}</Alert>}
            {verified ? (
              <Alert kind="success">Email verified. Taking you to the login page…</Alert>
            ) : (
              <button type="button" className="btn btn-primary" onClick={verifyNow} disabled={verifying}>
                {verifying ? <Spinner /> : <ArrowRight size={15} />} Verify email now
              </button>
            )}
          </div>
        )}
        <p className="text-sm" style={{ color: "var(--muted)" }}>
          Already verified? <Link href="/login" className="font-semibold underline" style={{ color: "var(--primary)" }}>Go to login</Link>
        </p>
      </div>
    );
  }

  return (
    <div>
      <h1 className="font-[family-name:var(--font-display)] text-3xl font-bold tracking-tight">Create your account</h1>
      <p className="mt-2 text-sm" style={{ color: "var(--muted)" }}>
        Start with the Free plan. Your private workspace is created automatically.
        {" The first 100 accounts get Pro free for 2 months."}
        {defaultPlan === "pro" && " You can upgrade to Pro after signing up."}
      </p>
      <form onSubmit={onSubmit} className="mt-7 space-y-4" noValidate>
        {error && <Alert kind="error">{error}</Alert>}
        <div>
          <label className="label" htmlFor="reg-name">Full name</label>
          <input id="reg-name" className="input" required minLength={2} maxLength={80} autoComplete="name" value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} placeholder="Alex Morgan" />
        </div>
        <div>
          <label className="label" htmlFor="reg-email">Work email</label>
          <input id="reg-email" className="input" type="email" required autoComplete="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="you@example.com" />
        </div>
        <div>
          <label className="label" htmlFor="reg-password">Password</label>
          <div className="relative">
            <input id="reg-password" className="input pr-11" type={show ? "text" : "password"} required autoComplete="new-password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} placeholder="At least 8 characters" />
            <button type="button" onClick={() => setShow((v) => !v)} className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded-lg" style={{ color: "var(--muted)" }} aria-label={show ? "Hide password" : "Show password"}>
              {show ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
          </div>
          <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs" aria-live="polite">
            {hints.map((h) => (
              <li key={h.label} style={{ color: h.ok ? "var(--success)" : "var(--subtle)" }}>
                {h.ok ? "✓" : "○"} {h.label}
              </li>
            ))}
          </ul>
        </div>
        <div>
          <label className="label" htmlFor="reg-ws">Workspace name <span className="font-normal">(optional)</span></label>
          <input id="reg-ws" className="input" maxLength={60} value={form.workspaceName} onChange={(e) => setForm({ ...form, workspaceName: e.target.value })} placeholder="Acme Studio" />
        </div>
        <input type="text" name="website" value={form.website} onChange={(e) => setForm({ ...form, website: e.target.value })} className="hidden" tabIndex={-1} autoComplete="off" aria-hidden="true" />
        <label className="flex items-start gap-2.5 text-sm cursor-pointer select-none" style={{ color: "var(--muted)" }}>
          <input type="checkbox" className="mt-0.5 accent-[color:var(--primary)]" checked={form.acceptTerms} onChange={(e) => setForm({ ...form, acceptTerms: e.target.checked })} />
          <span>
            I agree to the <Link href="/terms" className="underline" style={{ color: "var(--primary)" }}>Terms of Service</Link> and the <Link href="/privacy" className="underline" style={{ color: "var(--primary)" }}>Privacy Policy</Link>.
          </span>
        </label>
        <button type="submit" className="btn btn-primary btn-lg w-full" disabled={loading}>
          {loading ? <Spinner /> : <UserPlus size={16} />}
          {loading ? "Creating account…" : "Create free account"}
        </button>
      </form>
      <p className="mt-6 text-sm text-center" style={{ color: "var(--muted)" }}>
        Already have an account?{" "}
        <Link href="/login" className="font-semibold underline" style={{ color: "var(--primary)" }}>Log in</Link>
      </p>
      <p className="mt-3 text-[11px] text-center inline-flex items-center gap-1.5 w-full justify-center" style={{ color: "var(--subtle)" }}>
        <RotateCw size={11} /> We never post anything without your action.
      </p>
    </div>
  );
}
