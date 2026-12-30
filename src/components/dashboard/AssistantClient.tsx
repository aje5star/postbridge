"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Sparkles, Copy, Check, PenSquare, Settings2, ArrowRight } from "lucide-react";
import { Alert, Spinner } from "@/components/ui";
import { PLATFORM_LIST } from "@/lib/platforms";

export function AssistantClient({ planKey }: { planKey: string }) {
  const router = useRouter();
  const [prompt, setPrompt] = useState("");
  const [tone, setTone] = useState("friendly");
  const [platform, setPlatform] = useState("general");
  const [hashtags, setHashtags] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<{ message: string; code?: string } | null>(null);
  const [text, setText] = useState("");
  const [usage, setUsage] = useState<{ used: number; limit: number } | null>(null);
  const [copied, setCopied] = useState(false);

  if (planKey !== "pro") {
    return (
      <div className="space-y-5">
        <div>
          <h1 className="font-[family-name:var(--font-display)] text-2xl sm:text-3xl font-bold tracking-tight">AI Assistant</h1>
          <p className="mt-1 text-sm" style={{ color: "var(--muted)" }}>Draft captions in your tone with relevant hashtags.</p>
        </div>
        <div className="card p-8 text-center max-w-xl mx-auto">
          <div className="w-12 h-12 rounded-2xl brand-gradient text-white flex items-center justify-center mx-auto"><Sparkles size={22} /></div>
          <h2 className="mt-4 font-[family-name:var(--font-display)] text-xl font-semibold">AI drafting is a Pro feature</h2>
          <p className="mt-2 text-sm leading-relaxed" style={{ color: "var(--muted)" }}>
            Upgrade to Pro to generate caption drafts, rewrite for a specific platform and get hashtag suggestions. Each draft is counted against your monthly AI allowance.
          </p>
          <Link href="/dashboard/billing" className="btn btn-primary mt-5">Upgrade to Pro <ArrowRight size={15} /></Link>
        </div>
      </div>
    );
  }

  async function generate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    setCopied(false);
    try {
      const res = await fetch("/api/ai/generate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ prompt, tone, platform, includeHashtags: hashtags }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError({ message: data.error ?? "Generation failed.", code: data.code });
        return;
      }
      setText(data.text ?? "");
      if (data.usage) setUsage(data.usage);
    } catch {
      setError({ message: "Network error. Try again." });
    } finally {
      setLoading(false);
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      /* clipboard unavailable */
    }
  }

  function useInComposer() {
    router.push(`/dashboard/create?draft=${encodeURIComponent(text)}`);
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-[family-name:var(--font-display)] text-2xl sm:text-3xl font-bold tracking-tight">AI Assistant</h1>
        <p className="mt-1 text-sm" style={{ color: "var(--muted)" }}>Describe the post. Pick a tone and a platform. Edit the draft in the composer before publishing.</p>
      </div>

      <div className="grid lg:grid-cols-[1fr_1fr] gap-5 items-start">
        <form onSubmit={generate} className="card p-5 space-y-4">
          {error && (
            <Alert kind={error.code === "ai_not_configured" ? "warning" : "error"} title={error.code === "ai_not_configured" ? "AI provider not configured" : undefined} action={error.code === "plan_limit" ? <Link href="/dashboard/billing" className="btn btn-primary btn-sm">View plans</Link> : undefined}>
              {error.message}
              {error.code === "ai_not_configured" && (
                <p className="mt-1.5 text-xs inline-flex items-center gap-1.5"><Settings2 size={12} /> The server operator must set AI_API_KEY (and optionally AI_BASE_URL, AI_MODEL) before drafts can be generated.</p>
              )}
            </Alert>
          )}
          <div>
            <label className="label" htmlFor="ai-prompt">What is the post about?</label>
            <textarea id="ai-prompt" className="input !min-h-[130px]" required minLength={3} maxLength={2000} value={prompt} onChange={(e) => setPrompt(e.target.value)} placeholder="Example: Announce that our autumn collection is live with free shipping this week and a 15% discount for subscribers." />
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="label" htmlFor="ai-tone">Tone</label>
              <select id="ai-tone" className="input" value={tone} onChange={(e) => setTone(e.target.value)}>
                {["friendly", "professional", "bold", "casual", "inspirational"].map((t) => <option key={t} value={t}>{t[0].toUpperCase() + t.slice(1)}</option>)}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="ai-platform">Target platform</label>
              <select id="ai-platform" className="input" value={platform} onChange={(e) => setPlatform(e.target.value)}>
                <option value="general">General / any platform</option>
                {PLATFORM_LIST.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </div>
          </div>
          <label className="flex items-center gap-2.5 text-sm cursor-pointer" style={{ color: "var(--muted)" }}>
            <input type="checkbox" className="accent-[color:var(--primary)]" checked={hashtags} onChange={(e) => setHashtags(e.target.checked)} /> Include hashtags
          </label>
          <button type="submit" className="btn btn-primary w-full" disabled={loading}>
            {loading ? <Spinner /> : <Sparkles size={15} />} {loading ? "Generating…" : "Generate draft"}
          </button>
          {usage && <p className="text-xs text-center" style={{ color: "var(--subtle)" }}>AI generations this month: {usage.used} / {usage.limit}</p>}
        </form>

        <div className="card p-5">
          <div className="flex items-center justify-between mb-3">
            <h2 className="font-[family-name:var(--font-display)] font-semibold">Draft</h2>
            {text && (
              <div className="flex gap-2">
                <button type="button" className="btn btn-secondary btn-sm" onClick={copy}>{copied ? <Check size={13} /> : <Copy size={13} />} {copied ? "Copied" : "Copy"}</button>
                <button type="button" className="btn btn-primary btn-sm" onClick={useInComposer}><PenSquare size={13} /> Use in composer</button>
              </div>
            )}
          </div>
          {text ? (
            <>
              <textarea className="input !min-h-[260px] leading-relaxed" value={text} onChange={(e) => setText(e.target.value)} aria-label="Generated draft" />
              <p className="mt-2 text-xs" style={{ color: "var(--subtle)" }}>{text.length} characters · You can edit this text, then send it to the composer where platform limits are checked.</p>
            </>
          ) : (
            <div className="rounded-xl border border-dashed p-8 text-center text-sm" style={{ borderColor: "var(--border-strong)", color: "var(--muted)" }}>
              Your generated caption will appear here. AI output can be wrong — review it before publishing.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
