"use client";

import { useState } from "react";
import { Send } from "lucide-react";
import { Alert, Spinner } from "@/components/ui";

export function ContactForm() {
  const [form, setForm] = useState({ name: "", email: "", subject: "", message: "", website: "" });
  const [state, setState] = useState<{ loading: boolean; ok?: boolean; error?: string; message?: string }>({ loading: false });

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setState({ loading: true });
    try {
      const res = await fetch("/api/contact", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(form) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setState({ loading: false, error: data.error ?? "Message could not be sent." });
        return;
      }
      setState({ loading: false, ok: true, message: data.message });
      setForm({ name: "", email: "", subject: "", message: "", website: "" });
    } catch {
      setState({ loading: false, error: "Network error. Check your connection and try again." });
    }
  }

  if (state.ok) {
    return (
      <div className="space-y-4">
        <Alert kind="success" title="Message sent">{state.message}</Alert>
        <button type="button" className="btn btn-secondary" onClick={() => setState({ loading: false })}>
          Send another message
        </button>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      {state.error && <Alert kind="error">{state.error}</Alert>}
      <div className="grid sm:grid-cols-2 gap-4">
        <div>
          <label className="label" htmlFor="c-name">Name</label>
          <input id="c-name" className="input" required minLength={2} maxLength={80} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Alex Morgan" autoComplete="name" />
        </div>
        <div>
          <label className="label" htmlFor="c-email">Email</label>
          <input id="c-email" className="input" type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="alex@company.com" autoComplete="email" />
        </div>
      </div>
      <div>
        <label className="label" htmlFor="c-subject">Subject</label>
        <input id="c-subject" className="input" required minLength={3} maxLength={120} value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} placeholder="Question about Pro billing" />
      </div>
      <div>
        <label className="label" htmlFor="c-message">Message</label>
        <textarea id="c-message" className="input" rows={6} required minLength={10} maxLength={4000} value={form.message} onChange={(e) => setForm({ ...form, message: e.target.value })} placeholder="Tell us how we can help…" />
      </div>
      {/* honeypot */}
      <input type="text" name="website" value={form.website} onChange={(e) => setForm({ ...form, website: e.target.value })} className="hidden" tabIndex={-1} autoComplete="off" aria-hidden="true" />
      <button type="submit" className="btn btn-primary btn-lg" disabled={state.loading}>
        {state.loading ? <Spinner /> : <Send size={16} />}
        {state.loading ? "Sending…" : "Send message"}
      </button>
    </form>
  );
}
