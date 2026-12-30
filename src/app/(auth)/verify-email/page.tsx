"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { MailCheck } from "lucide-react";
import { Alert, Spinner } from "@/components/ui";

function VerifyInner() {
  const params = useSearchParams();
  const token = params.get("token") ?? "";
  const [state, setState] = useState<{ status: "working" | "ok" | "error"; message: string }>({ status: "working", message: "Verifying your email…" });
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    if (!token) {
      setState({ status: "error", message: "This link is missing its token. Open the link from your email again." });
      return;
    }
    fetch("/api/auth/verify-email", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token }) })
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (res.ok) setState({ status: "ok", message: data.message ?? "Email verified." });
        else setState({ status: "error", message: data.error ?? "Verification failed." });
      })
      .catch(() => setState({ status: "error", message: "Network error. Try again." }));
  }, [token]);

  return (
    <div className="space-y-5">
      <div className="w-12 h-12 rounded-2xl brand-gradient text-white flex items-center justify-center">
        {state.status === "working" ? <Spinner className="!w-5 !h-5" /> : <MailCheck size={22} />}
      </div>
      <h1 className="font-[family-name:var(--font-display)] text-3xl font-bold tracking-tight">Email verification</h1>
      <Alert kind={state.status === "ok" ? "success" : state.status === "error" ? "error" : "info"}>{state.message}</Alert>
      {state.status === "ok" && (
        <Link href="/login?registered=1" className="btn btn-primary btn-lg w-full">Continue to login</Link>
      )}
      {state.status === "error" && (
        <Link href="/login" className="btn btn-secondary w-full">Go to login and request a new link</Link>
      )}
    </div>
  );
}

export default function VerifyEmailPage() {
  return (
    <Suspense fallback={<div className="py-10 flex justify-center"><Spinner /></div>}>
      <VerifyInner />
    </Suspense>
  );
}
