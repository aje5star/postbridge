"use client";

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Upload, ImagePlus, X, Link2, Hash, Sparkles, Save, CalendarClock, Send, Eye, AlertCircle, CheckCircle2, Film, Trash2, Clock, Info, RefreshCw, ChevronLeft, ChevronRight, Layers, Plus, ExternalLink, RotateCcw,
} from "lucide-react";
import { Alert, Spinner, StatusBadge, PageLoader } from "@/components/ui";
import { PlatformBadge } from "@/components/PlatformIcon";
import { PLATFORMS, type PlatformId, ALLOWED_MEDIA_MIME_TYPES } from "@/lib/platforms";
import { validateContentForPlatform } from "@/lib/validation";

type Account = { id: string; platform: PlatformId; platformName: string; account_name: string; account_handle: string | null; status: string; tokenState: string };
type MediaItem = { id: string; fileName: string; mimeType: string; kind: "image" | "video"; sizeBytes: number; url: string; postId?: string | null };
type DestState = { caption: string; edited: boolean };

const QUICK_HASHTAGS = ["#launch", "#newdrop", "#behindthescenes", "#tips", "#sale", "#community"];
const HARD_TYPES = ALLOWED_MEDIA_MIME_TYPES;

function formatBytes(n: number) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

function ComposerInner() {
  const router = useRouter();
  const params = useSearchParams();
  const postIdParam = params.get("postId");

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [planKey, setPlanKey] = useState("free");
  const [mediaLib, setMediaLib] = useState<MediaItem[]>([]);
  const [limits, setLimits] = useState<{ maxUploadMb: number; maxMediaPerPost: number }>({ maxUploadMb: 25, maxMediaPerPost: 4 });

  const [postId, setPostId] = useState<string | null>(postIdParam);
  const [title, setTitle] = useState("");
  const [baseCaption, setBaseCaption] = useState("");
  const [linkUrl, setLinkUrl] = useState("");
  const [scheduledLocal, setScheduledLocal] = useState("");
  const [selected, setSelected] = useState<Record<string, DestState>>({});
  const [attached, setAttached] = useState<MediaItem[]>([]);
  const [activeTab, setActiveTab] = useState<string>("master"); // "master" | accountId
  const [libraryOpen, setLibraryOpen] = useState(false);

  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState<"draft" | "schedule" | "publish" | null>(null);
  const [result, setResult] = useState<{ kind: "success" | "error"; text: string; details?: string[]; postId?: string } | null>(null);
  const [livePost, setLivePost] = useState<any | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const pollRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const loadLibrary = useCallback(async () => {
    const res = await fetch("/api/media");
    if (res.ok) {
      const d = await res.json();
      setMediaLib(d.media ?? []);
      if (d.limits) setLimits(d.limits);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      try {
        const [accRes, mediaRes] = await Promise.all([fetch("/api/social/accounts"), fetch("/api/media")]);
        const accData = await accRes.json().catch(() => ({}));
        const mediaData = await mediaRes.json().catch(() => ({}));
        if (cancelled) return;
        setAccounts((accData.accounts ?? []).filter((a: Account) => a.status !== "disconnected"));
        setPlanKey(accData.limits?.plan ?? "free");
        setMediaLib(mediaData.media ?? []);
        if (mediaData.limits) setLimits(mediaData.limits);

        if (postIdParam) {
          const res = await fetch(`/api/posts/${postIdParam}`);
          const data = await res.json().catch(() => ({}));
          if (!res.ok) throw new Error(data.error ?? "Post could not be loaded.");
          const p = data.post;
          if (cancelled) return;
          setPostId(p.id);
          setTitle(p.title ?? "");
          setBaseCaption(p.base_caption ?? "");
          setLinkUrl(p.link_url ?? "");
          if (p.scheduled_for) {
            const d = new Date(p.scheduled_for);
            const pad = (n: number) => String(n).padStart(2, "0");
            setScheduledLocal(`${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`);
          }
          const sel: Record<string, DestState> = {};
          for (const d of p.destinations ?? []) {
            if (d.social_account_id && d.status !== "published" && d.status !== "cancelled") {
              sel[d.social_account_id] = { caption: d.caption ?? "", edited: (d.caption ?? "") !== (p.base_caption ?? "") };
            }
          }
          setSelected(sel);
          setAttached((p.media ?? []).map((m: any) => ({ id: m.id, fileName: m.file_name, mimeType: m.mime_type, kind: m.kind, sizeBytes: m.size_bytes, url: `/api/media/${m.id}/file` })));
          setLivePost(p);
        } else {
          const draftParam = params.get("draft");
          if (draftParam) setBaseCaption(draftParam.slice(0, 5000));
          const mediaParam = params.get("media");
          if (mediaParam) {
            const item = (mediaData.media ?? []).find((m: any) => m.id === mediaParam);
            if (item) setAttached([{ id: item.id, fileName: item.fileName, mimeType: item.mimeType, kind: item.kind, sizeBytes: item.sizeBytes, url: item.url }]);
          }
        }
      } catch (e: any) {
        if (!cancelled) setLoadError(e?.message ?? "Could not load the composer.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
      if (pollRef.current) clearTimeout(pollRef.current);
    };
  }, [postIdParam, params]);

  const selectedAccounts = useMemo(() => accounts.filter((a) => selected[a.id]), [accounts, selected]);
  const selectedIds = Object.keys(selected).filter((id) => accounts.some((a) => a.id === id));
  const activeAccount = activeTab !== "master" ? accounts.find((a) => a.id === activeTab) : undefined;

  function captionFor(accountId: string): string {
    const s = selected[accountId];
    if (!s) return baseCaption;
    return s.edited ? s.caption : baseCaption;
  }

  function toggleAccount(acc: Account) {
    setSelected((prev) => {
      const next = { ...prev };
      if (next[acc.id]) {
        delete next[acc.id];
        if (activeTab === acc.id) setActiveTab("master");
      } else {
        next[acc.id] = { caption: baseCaption, edited: false };
      }
      return next;
    });
    setResult(null);
  }

  function updateDestCaption(accountId: string, value: string) {
    setSelected((prev) => {
      if (!prev[accountId]) return prev;
      return { ...prev, [accountId]: { caption: value, edited: value !== baseCaption } };
    });
  }

  function resetDestCaption(accountId: string) {
    setSelected((prev) => (prev[accountId] ? { ...prev, [accountId]: { caption: baseCaption, edited: false } } : prev));
  }

  // ---------- validation ----------
  const validation = useMemo(() => {
    const perDest: Record<string, { errors: string[]; warnings: string[]; count: number; limit: number }> = {};
    for (const acc of selectedAccounts) {
      const meta = PLATFORMS[acc.platform];
      const caption = captionFor(acc.id);
      const issues = validateContentForPlatform(acc.platform, {
        caption,
        title,
        linkUrl: linkUrl.trim() || null,
        media: attached.map((m) => ({ fileName: m.fileName, mimeType: m.mimeType, kind: m.kind, sizeBytes: m.sizeBytes, buffer: undefined as any })),
      }).filter((i) => !(i.code === "empty" && (baseCaption.trim() || attached.length > 0 || title.trim())));
      perDest[acc.id] = {
        errors: issues.filter((i) => i.severity === "error").map((i) => i.message),
        warnings: issues.filter((i) => i.severity === "warning").map((i) => i.message),
        count: caption.length,
        limit: meta.charLimit,
      };
    }
    const totalErrors = Object.values(perDest).reduce((n, d) => n + d.errors.length, 0);
    return { perDest, totalErrors };
  }, [selectedAccounts, selected, baseCaption, title, linkUrl, attached]);

  // ---------- media ----------
  async function uploadFiles(files: FileList | File[]) {
    setUploadError(null);
    const list = Array.from(files);
    if (list.length === 0) return;
    setUploading(true);
    const uploaded: MediaItem[] = [];
    for (const file of list) {
      if (!HARD_TYPES.includes(file.type || "")) {
        const ext = file.name.split(".").pop()?.toLowerCase();
        if (!["jpg", "jpeg", "png", "webp", "gif", "mp4", "mov", "webm"].includes(ext ?? "")) {
          setUploadError(`${file.name}: only JPG, PNG, WEBP, GIF, MP4, MOV and WEBM are allowed.`);
          continue;
        }
      }
      if (file.size > limits.maxUploadMb * 1024 * 1024) {
        setUploadError(`${file.name} is larger than your plan's ${limits.maxUploadMb} MB upload limit.`);
        continue;
      }
      const fd = new FormData();
      fd.append("file", file);
      try {
        const res = await fetch("/api/media", { method: "POST", body: fd });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          setUploadError(data.error ?? `${file.name} could not be uploaded.`);
          continue;
        }
        const m = data.media;
        uploaded.push({ id: m.id, fileName: m.fileName, mimeType: m.mimeType, kind: m.kind, sizeBytes: m.sizeBytes, url: m.url });
      } catch {
        setUploadError(`${file.name}: network error during upload.`);
      }
    }
    setUploading(false);
    if (uploaded.length) {
      setAttached((prev) => {
        const existing = new Set(prev.map((p) => p.id));
        return [...prev, ...uploaded.filter((u) => !existing.has(u.id))];
      });
      loadLibrary();
    }
    if (fileInput.current) fileInput.current.value = "";
  }

  function removeAttached(id: string) {
    setAttached((prev) => prev.filter((m) => m.id !== id));
  }

  function toggleFromLibrary(item: MediaItem) {
    setAttached((prev) => (prev.some((p) => p.id === item.id) ? prev.filter((p) => p.id !== item.id) : [...prev, item]));
  }

  async function deleteFromLibrary(id: string) {
    const res = await fetch(`/api/media/${id}`, { method: "DELETE" });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setUploadError(data.error ?? "Media could not be deleted.");
      return;
    }
    setMediaLib((prev) => prev.filter((m) => m.id !== id));
    setAttached((prev) => prev.filter((m) => m.id !== id));
  }

  // ---------- live status polling after publish/schedule ----------
  const pollPost = useCallback(async (id: string) => {
    try {
      const res = await fetch(`/api/posts/${id}`);
      if (!res.ok) return;
      const data = await res.json();
      setLivePost(data.post);
      const stillRunning = (data.post?.destinations ?? []).some((d: any) => d.status === "pending" || d.status === "processing");
      if (stillRunning) {
        pollRef.current = setTimeout(() => pollPost(id), 2500);
      } else if (pollRef.current) {
        clearTimeout(pollRef.current);
      }
    } catch {
      /* ignore polling errors */
    }
  }, []);

  useEffect(() => {
    return () => {
      if (pollRef.current) clearTimeout(pollRef.current);
    };
  }, []);

  // ---------- submit ----------
  async function submit(mode: "draft" | "schedule" | "publish") {
    setResult(null);
    if (mode !== "draft") {
      if (selectedAccounts.length === 0) {
        setResult({ kind: "error", text: "Select at least one social account destination." });
        return;
      }
      if (validation.totalErrors > 0) {
        setResult({ kind: "error", text: "Fix the validation errors before continuing.", details: Object.values(validation.perDest).flatMap((d) => d.errors) });
        return;
      }
    }
    if (linkUrl.trim() && !/^https?:\/\/[^\s]+$/i.test(linkUrl.trim())) {
      setResult({ kind: "error", text: "The link must start with http:// or https://" });
      return;
    }
    let scheduledIso: string | null = null;
    if (mode === "schedule") {
      if (!scheduledLocal) {
        setResult({ kind: "error", text: "Choose a date and time to schedule this post." });
        return;
      }
      const d = new Date(scheduledLocal);
      if (Number.isNaN(d.getTime()) || d.getTime() < Date.now() + 60_000) {
        setResult({ kind: "error", text: "The scheduled time must be at least one minute in the future." });
        return;
      }
      scheduledIso = d.toISOString();
    }
    if (mode === "publish" && !window.confirm(`Publish this post to ${selectedAccounts.length} destination${selectedAccounts.length === 1 ? "" : "s"} now?\n\nEach destination is sent separately and only marked Published after the platform confirms.`)) {
      return;
    }

    setSubmitting(mode);
    try {
      const body = {
        title: title.trim(),
        baseCaption,
        linkUrl: linkUrl.trim() || null,
        status: mode,
        scheduledFor: scheduledIso,
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
        mediaIds: attached.map((m) => m.id),
        destinations: selectedAccounts.map((a) => ({ socialAccountId: a.id, caption: captionFor(a.id) })),
      };
      const res = await fetch(postId ? `/api/posts/${postId}` : "/api/posts", {
        method: postId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setResult({ kind: "error", text: data.error ?? "The post could not be saved.", details: Array.isArray(data.details) ? data.details : undefined });
        setSubmitting(null);
        return;
      }
      const id = data.postId ?? postId;
      setPostId(id);
      if (mode === "draft") {
        setResult({ kind: "success", text: data.message ?? "Draft saved.", postId: id });
        if (!postIdParam && id) router.replace(`/dashboard/create?postId=${id}`);
      } else {
        setResult({
          kind: "success",
          text: data.message ?? (mode === "schedule" ? "Post scheduled." : "Publishing started."),
          postId: id,
        });
        if (id) pollPost(id);
      }
    } catch {
      setResult({ kind: "error", text: "Network error. Check your connection and try again." });
    } finally {
      setSubmitting(null);
    }
  }

  if (loading) return <PageLoader label="Loading composer" />;
  if (loadError) {
    return (
      <div className="space-y-4">
        <Alert kind="error" title="Composer could not load">{loadError}</Alert>
        <Link href="/dashboard/create" className="btn btn-primary">Start a new post</Link>
      </div>
    );
  }

  const activeCaption = activeAccount ? (activeAccount.id === "master" ? baseCaption : selected[activeAccount.id]?.edited ? selected[activeAccount.id].caption : baseCaption) : baseCaption;
  const activeMeta = activeAccount ? PLATFORMS[activeAccount.platform] : null;
  const previewPlatform: PlatformId | undefined = activeAccount?.platform ?? selectedAccounts[0]?.platform;
  const previewCaption = activeAccount ? activeCaption : selectedAccounts[0] ? captionFor(selectedAccounts[0].id) : baseCaption;
  const previewAccount = activeAccount ?? selectedAccounts[0];
  const masterLimit = selectedAccounts.length ? Math.min(...selectedAccounts.map((a) => PLATFORMS[a.platform].charLimit)) : 0;
  const editDisabled = livePost?.status === "publishing";

  function addHashtag(tag: string) {
    if (activeAccount) {
      const cur = activeCaption;
      if (!cur.includes(tag)) updateDestCaption(activeAccount.id, `${cur.trimEnd()}${cur.trim() ? " " : ""}${tag}`.slice(0, PLATFORMS[activeAccount.platform].charLimit));
    } else if (!baseCaption.includes(tag)) {
      setBaseCaption(`${baseCaption.trimEnd()}${baseCaption.trim() ? " " : ""}${tag}`);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-[family-name:var(--font-display)] text-2xl sm:text-3xl font-bold tracking-tight">{postId ? "Edit post" : "Create post"}</h1>
          <p className="mt-1 text-sm" style={{ color: "var(--muted)" }}>Write once, tailor each destination, then save as a draft, schedule it or publish now.</p>
        </div>
        <div className="flex items-center gap-2">
          <Link href="/dashboard/drafts" className="btn btn-ghost btn-sm">Drafts</Link>
          <Link href="/dashboard/scheduled" className="btn btn-secondary btn-sm"><Clock size={14} /> Queue</Link>
        </div>
      </div>

      {editDisabled && (
        <Alert kind="warning">This post is publishing right now. Editing is locked until the worker finishes.</Alert>
      )}

      {result && (
        <Alert kind={result.kind} title={result.kind === "error" ? "Action needed" : undefined} onClose={() => setResult(null)}>
          {result.text}
          {result.details && (
            <ul className="mt-1.5 list-disc pl-4 space-y-0.5 text-xs">
              {result.details.map((d, i) => <li key={i}>{d}</li>)}
            </ul>
          )}
          {result.kind === "success" && result.postId && (
            <div className="mt-2 flex flex-wrap gap-2">
              {result.text.includes("Draft") && <Link href="/dashboard/drafts" className="btn btn-secondary btn-sm">Go to drafts</Link>}
              <Link href="/dashboard/scheduled" className="btn btn-secondary btn-sm">Open queue &amp; results</Link>
            </div>
          )}
        </Alert>
      )}

      <div className="grid xl:grid-cols-[1.12fr_0.88fr] gap-5 items-start">
        {/* ------------------------- editor column ------------------------- */}
        <div className="space-y-5 min-w-0">
          {/* content */}
          <section className="card p-5">
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-[family-name:var(--font-display)] font-semibold inline-flex items-center gap-2"><Layers size={17} style={{ color: "var(--primary)" }} /> Content</h2>
              <Link href="/dashboard/assistant" className="btn btn-secondary btn-sm"><Sparkles size={14} /> AI draft</Link>
            </div>

            {/* destination tabs */}
            {selectedAccounts.length > 0 && (
              <div className="mb-4 -mx-1 px-1 overflow-x-auto scrollbar-thin">
                <div className="flex gap-1.5 w-max pb-1" role="tablist" aria-label="Caption version">
                  <button type="button" role="tab" aria-selected={activeTab === "master"} onClick={() => setActiveTab("master")} className={`chip ${activeTab === "master" ? "chip-active" : ""}`}>
                    Master caption
                  </button>
                  {selectedAccounts.map((a) => (
                    <button key={a.id} type="button" role="tab" aria-selected={activeTab === a.id} onClick={() => setActiveTab(a.id)} className={`chip ${activeTab === a.id ? "chip-active" : ""}`}>
                      <PlatformBadge platform={a.platform} size={18} iconSize={10} rounded="rounded-md" />
                      <span className="max-w-[9.5rem] truncate">{a.account_name}</span>
                      {selected[a.id]?.edited && <span className="w-1.5 h-1.5 rounded-full" style={{ background: "var(--primary-2)" }} title="Custom caption" />}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="space-y-4">
              <div>
                <label className="label" htmlFor="post-title">Title <span className="font-normal">(optional · used by Reddit, YouTube, Pinterest and Medium)</span></label>
                <input id="post-title" className="input" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={160} placeholder="e.g. Our autumn collection is live" disabled={editDisabled} />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="label !mb-0" htmlFor="post-caption">
                    {activeAccount ? <>Caption for <span style={{ color: "var(--fg)" }}>{activeAccount.account_name}</span></> : "Master caption"}
                  </label>
                  {activeAccount && selected[activeAccount.id]?.edited && (
                    <button type="button" className="text-xs inline-flex items-center gap-1 underline" style={{ color: "var(--primary)" }} onClick={() => resetDestCaption(activeAccount.id)}>
                      <RotateCcw size={11} /> Reset to master
                    </button>
                  )}
                </div>
                <textarea
                  id="post-caption"
                  className="input !min-h-[150px] leading-relaxed"
                  value={activeCaption}
                  disabled={editDisabled}
                  onChange={(e) => (activeAccount ? updateDestCaption(activeAccount.id, e.target.value) : setBaseCaption(e.target.value))}
                  placeholder={activeAccount ? `Write a version just for ${PLATFORMS[activeAccount.platform].name}…` : "What do you want to share? Write your caption, add hashtags, and PostBridge will create a version for each destination."}
                />
                <div className="mt-1.5 flex items-center justify-between text-xs gap-3">
                  <span style={{ color: "var(--muted)" }}>
                    {activeMeta ? `${PLATFORMS[activeAccount!.platform].name} limit: ${activeMeta.charLimit.toLocaleString()} characters` : selectedAccounts.length ? `Shortest selected limit: ${masterLimit.toLocaleString()} characters` : "Select destinations to see platform limits"}
                  </span>
                  <span className="font-semibold tabular-nums" style={{ color: activeMeta && activeCaption.length > activeMeta.charLimit ? "var(--danger)" : activeMeta && activeCaption.length > activeMeta.charLimit * 0.9 ? "var(--warning)" : "var(--muted)" }}>
                    {activeCaption.length.toLocaleString()}{activeMeta ? ` / ${activeMeta.charLimit.toLocaleString()}` : ""}
                  </span>
                </div>
                {activeAccount && !selected[activeAccount.id]?.edited && (
                  <p className="mt-1.5 text-xs inline-flex items-center gap-1.5" style={{ color: "var(--subtle)" }}>
                    <Info size={12} /> Editing here creates an independent version for {activeAccount.account_name}. Other destinations are not changed.
                  </p>
                )}
              </div>

              <div>
                <label className="label">Hashtags <span className="font-normal">(click to add to the active caption)</span></label>
                <div className="flex flex-wrap gap-1.5">
                  {QUICK_HASHTAGS.map((t) => (
                    <button key={t} type="button" className="chip hover:border-[color:var(--primary)]" onClick={() => addHashtag(t)} disabled={editDisabled}>
                      <Hash size={11} /> {t.slice(1)}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="label" htmlFor="post-link">Link <span className="font-normal">(optional)</span></label>
                <div className="relative">
                  <Link2 size={15} className="absolute left-3 top-1/2 -translate-y-1/2" style={{ color: "var(--subtle)" }} />
                  <input id="post-link" className="input !pl-9" type="url" value={linkUrl} onChange={(e) => setLinkUrl(e.target.value)} placeholder="https://example.com/your-page" disabled={editDisabled} />
                </div>
              </div>
            </div>
          </section>

          {/* media */}
          <section className="card p-5">
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-[family-name:var(--font-display)] font-semibold inline-flex items-center gap-2"><ImagePlus size={17} style={{ color: "var(--primary)" }} /> Media</h2>
              <div className="flex items-center gap-2">
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setLibraryOpen(true)}>Media library ({mediaLib.length})</button>
                <button type="button" className="btn btn-primary btn-sm" onClick={() => fileInput.current?.click()} disabled={uploading || editDisabled}>
                  {uploading ? <Spinner /> : <Upload size={14} />} {uploading ? "Uploading…" : "Upload"}
                </button>
                <input ref={fileInput} type="file" className="hidden" accept=".jpg,.jpeg,.png,.webp,.gif,.mp4,.mov,.webm,image/jpeg,image/png,image/webp,image/gif,video/mp4,video/quicktime,video/webm" multiple onChange={(e) => e.target.files && uploadFiles(e.target.files)} />
              </div>
            </div>

            {uploadError && <div className="mb-3"><Alert kind="error" onClose={() => setUploadError(null)}>{uploadError}</Alert></div>}

            <div
              className="rounded-xl border border-dashed p-5 text-center text-sm transition-colors"
              style={{ borderColor: "var(--border-strong)", background: "color-mix(in srgb, var(--surface-2) 60%, transparent)" }}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                if (e.dataTransfer.files?.length && !editDisabled) uploadFiles(e.dataTransfer.files);
              }}
            >
              <p style={{ color: "var(--muted)" }}>Drag and drop files here, or use <strong style={{ color: "var(--fg)" }}>Upload</strong>.</p>
              <p className="mt-1 text-xs" style={{ color: "var(--subtle)" }}>JPG, PNG, WEBP, GIF, MP4, MOV · up to {limits.maxUploadMb} MB per file · up to {limits.maxMediaPerPost} files per post ({planKey === "pro" ? "Pro" : "Free"} plan)</p>
            </div>

            {attached.length > 0 && (
              <ul className="mt-4 grid sm:grid-cols-2 gap-3">
                {attached.map((m) => (
                  <li key={m.id} className="flex items-center gap-3 rounded-xl border p-2.5" style={{ borderColor: "var(--border)" }}>
                    <div className="w-14 h-14 rounded-lg overflow-hidden shrink-0 border flex items-center justify-center" style={{ borderColor: "var(--border)", background: "var(--surface-2)" }}>
                      {m.kind === "image" ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={m.url} alt={m.fileName} className="w-full h-full object-cover" />
                      ) : (
                        <Film size={20} style={{ color: "var(--primary)" }} />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium truncate">{m.fileName}</p>
                      <p className="text-xs" style={{ color: "var(--muted)" }}>{m.kind === "video" ? "Video" : "Image"} · {formatBytes(m.sizeBytes)}</p>
                    </div>
                    <button type="button" className="btn btn-ghost btn-sm !p-1.5" onClick={() => removeAttached(m.id)} aria-label={`Remove ${m.fileName}`} disabled={editDisabled}>
                      <X size={15} />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* destinations */}
          <section className="card p-5">
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-[family-name:var(--font-display)] font-semibold inline-flex items-center gap-2"><Send size={17} style={{ color: "var(--primary)" }} /> Destinations</h2>
              {selectedAccounts.length > 0 && (
                <button type="button" className="text-xs font-semibold underline" style={{ color: "var(--primary)" }} onClick={() => { setSelected({}); setActiveTab("master"); }}>
                  Clear selection
                </button>
              )}
            </div>

            {accounts.length === 0 ? (
              <div className="rounded-xl border p-5 text-sm text-center" style={{ borderColor: "var(--border)", color: "var(--muted)" }}>
                <p>You have no connected social accounts yet.</p>
                <Link href="/dashboard/accounts" className="btn btn-primary btn-sm mt-3"><Link2 size={14} /> Connect an account</Link>
                <p className="mt-2 text-xs" style={{ color: "var(--subtle)" }}>You can still write and save a draft without destinations.</p>
              </div>
            ) : (
              <div className="grid sm:grid-cols-2 gap-2.5">
                {accounts.map((acc) => {
                  const meta = PLATFORMS[acc.platform];
                  const isSel = Boolean(selected[acc.id]);
                  const v = validation.perDest[acc.id];
                  return (
                    <button
                      key={acc.id}
                      type="button"
                      onClick={() => toggleAccount(acc)}
                      disabled={editDisabled}
                      className="flex items-start gap-3 rounded-xl border p-3 text-left transition-all"
                      style={{
                        borderColor: isSel ? "color-mix(in srgb, var(--primary) 60%, transparent)" : "var(--border)",
                        background: isSel ? "color-mix(in srgb, var(--primary) 9%, transparent)" : "var(--surface)",
                      }}
                      aria-pressed={isSel}
                    >
                      <PlatformBadge platform={acc.platform} size={36} iconSize={16} />
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold truncate">{acc.account_name}</p>
                        <p className="text-xs truncate" style={{ color: "var(--muted)" }}>{meta.name}{acc.account_handle ? ` · ${acc.account_handle}` : ""}</p>
                        {isSel && v && (
                          <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px]">
                            <span className="tabular-nums" style={{ color: v.count > v.limit ? "var(--danger)" : "var(--muted)" }}>{v.count}/{v.limit}</span>
                            {v.errors.length > 0 ? (
                              <span className="badge badge-red !py-0">{v.errors.length} issue{v.errors.length === 1 ? "" : "s"}</span>
                            ) : (
                              <span className="badge badge-green !py-0">Valid</span>
                            )}
                          </div>
                        )}
                        {isSel && acc.status !== "connected" && (
                          <p className="mt-1 text-[11px]" style={{ color: "var(--warning)" }}>Account needs to be reconnected before publishing.</p>
                        )}
                      </div>
                      <span className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 mt-0.5`} style={{ borderColor: isSel ? "var(--primary)" : "var(--border-strong)", background: isSel ? "var(--primary)" : "transparent", color: "#fff" }}>
                        {isSel && <CheckCircle2 size={13} />}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            {/* per-destination details */}
            {selectedAccounts.length > 0 && (
              <div className="mt-5 space-y-2.5">
                <p className="label !mb-1">Destination versions</p>
                {selectedAccounts.map((acc) => {
                  const v = validation.perDest[acc.id];
                  const edited = selected[acc.id]?.edited;
                  return (
                    <div key={acc.id} className="rounded-xl border p-3" style={{ borderColor: v.errors.length ? "color-mix(in srgb, var(--danger) 45%, transparent)" : "var(--border)" }}>
                      <div className="flex items-center gap-2.5">
                        <PlatformBadge platform={acc.platform} size={26} iconSize={12} rounded="rounded-lg" />
                        <span className="text-sm font-medium truncate flex-1">{acc.account_name}</span>
                        <span className="text-[11px] tabular-nums" style={{ color: v.count > v.limit ? "var(--danger)" : "var(--muted)" }}>{v.count}/{v.limit}</span>
                        <button type="button" className="btn btn-ghost btn-sm !py-1 !px-2" onClick={() => setActiveTab(activeTab === acc.id ? "master" : acc.id)}>
                          {activeTab === acc.id ? "Editing" : "Edit caption"}
                        </button>
                      </div>
                      {edited && (
                        <p className="mt-2 text-xs rounded-lg px-2.5 py-1.5 whitespace-pre-wrap line-clamp-2" style={{ background: "var(--surface-2)", color: "var(--muted)" }}>
                          {selected[acc.id].caption || <em>Empty caption</em>}
                        </p>
                      )}
                      {v.errors.length > 0 && (
                        <ul className="mt-2 space-y-1">
                          {v.errors.map((err, i) => (
                            <li key={i} className="text-xs flex gap-1.5" style={{ color: "var(--danger)" }}><AlertCircle size={13} className="shrink-0 mt-0.5" /> {err}</li>
                          ))}
                        </ul>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        {/* ------------------------- side column ------------------------- */}
        <div className="space-y-5 xl:sticky xl:top-20">
          {/* publish actions */}
          <section className="card p-5">
            <h2 className="font-[family-name:var(--font-display)] font-semibold mb-4 inline-flex items-center gap-2"><CalendarClock size={17} style={{ color: "var(--primary)" }} /> Schedule &amp; publish</h2>

            {validation.totalErrors > 0 && selectedAccounts.length > 0 && (
              <div className="mb-4">
                <Alert kind="error" title={`${validation.totalErrors} validation issue${validation.totalErrors === 1 ? "" : "s"}`}>
                  Scheduling and publishing are blocked until every selected destination passes validation. Drafts can still be saved.
                </Alert>
              </div>
            )}

            <div>
              <label className="label" htmlFor="sched-when">Schedule date &amp; time <span className="font-normal">(your local time)</span></label>
              <input id="sched-when" type="datetime-local" className="input" value={scheduledLocal} onChange={(e) => setScheduledLocal(e.target.value)} disabled={editDisabled} />
              <div className="flex flex-wrap gap-1.5 mt-2">
                {[
                  { label: "In 1 hour", get: () => new Date(Date.now() + 3600_000) },
                  { label: "Tomorrow 9:00", get: () => { const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(9, 0, 0, 0); return d; } },
                  { label: "Next Monday 9:00", get: () => { const d = new Date(); const diff = ((8 - d.getDay()) % 7) || 7; d.setDate(d.getDate() + diff); d.setHours(9, 0, 0, 0); return d; } },
                ].map((q) => (
                  <button
                    key={q.label}
                    type="button"
                    className="chip hover:border-[color:var(--primary)]"
                    disabled={editDisabled}
                    onClick={() => {
                      const d = q.get();
                      const pad = (n: number) => String(n).padStart(2, "0");
                      setScheduledLocal(`${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`);
                    }}
                  >
                    {q.label}
                  </button>
                ))}
              </div>
              <p className="mt-1.5 text-xs inline-flex items-center gap-1.5" style={{ color: "var(--subtle)" }}>
                <Clock size={12} /> {Intl.DateTimeFormat().resolvedOptions().timeZone} · stored as an exact UTC time. A server-side worker publishes it even if your browser is closed.
              </p>
            </div>

            <div className="grid sm:grid-cols-2 gap-2.5 mt-5">
              <button type="button" className="btn btn-secondary" onClick={() => submit("draft")} disabled={submitting !== null || editDisabled}>
                {submitting === "draft" ? <Spinner /> : <Save size={15} />} Save draft
              </button>
              <button type="button" className="btn btn-secondary" onClick={() => submit("schedule")} disabled={submitting !== null || editDisabled || selectedAccounts.length === 0 || validation.totalErrors > 0}>
                {submitting === "schedule" ? <Spinner /> : <CalendarClock size={15} />} Schedule
              </button>
            </div>
            <button type="button" className="btn btn-primary btn-lg w-full mt-2.5" onClick={() => submit("publish")} disabled={submitting !== null || editDisabled || selectedAccounts.length === 0 || validation.totalErrors > 0}>
              {submitting === "publish" ? <Spinner /> : <Send size={16} />} Publish now{selectedAccounts.length > 0 ? ` · ${selectedAccounts.length} destination${selectedAccounts.length === 1 ? "" : "s"}` : ""}
            </button>
            <p className="mt-2 text-[11px] text-center" style={{ color: "var(--subtle)" }}>
              Each destination counts as one publishing action against your monthly plan limit.
            </p>
          </section>

          {/* live status */}
          {livePost && livePost.destinations?.length > 0 && (
            <section className="card p-5">
              <div className="flex items-center justify-between mb-3">
                <h2 className="font-[family-name:var(--font-display)] font-semibold">Publishing status</h2>
                <StatusBadge status={livePost.status} />
              </div>
              <ul className="space-y-2">
                {livePost.destinations.map((d: any) => (
                  <li key={d.id} className="rounded-xl border p-3 text-sm" style={{ borderColor: "var(--border)" }}>
                    <div className="flex items-center gap-2.5">
                      <PlatformBadge platform={d.platform as PlatformId} size={26} iconSize={12} rounded="rounded-lg" />
                      <span className="font-medium truncate flex-1">{d.account_name ?? "Disconnected"}</span>
                      <StatusBadge status={d.status} />
                    </div>
                    {d.status === "scheduled" && d.scheduled_for && <p className="mt-1.5 text-xs" style={{ color: "var(--muted)" }}>Runs {new Date(d.scheduled_for).toLocaleString()}</p>}
                    {d.error_message && <p className="mt-1.5 text-xs break-words" style={{ color: "var(--danger)" }}>{d.error_message}</p>}
                    <div className="mt-2 flex gap-2">
                      {d.status === "published" && d.external_url && (
                        <a href={d.external_url} target="_blank" rel="noreferrer noopener" className="btn btn-ghost btn-sm"><ExternalLink size={12} /> Open post</a>
                      )}
                      {d.status === "failed" && (
                        <button type="button" className="btn btn-secondary btn-sm" onClick={async () => { await fetch(`/api/destinations/${d.id}/retry`, { method: "POST" }); pollPost(livePost.id); }}>
                          <RefreshCw size={12} /> Retry
                        </button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
              {(livePost.status === "publishing" || livePost.destinations.some((d: any) => ["pending", "processing"].includes(d.status))) && (
                <p className="mt-3 text-xs inline-flex items-center gap-1.5" style={{ color: "var(--muted)" }}><Spinner /> Waiting for platforms to confirm…</p>
              )}
            </section>
          )}

          {/* preview */}
          <section className="card p-5">
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-[family-name:var(--font-display)] font-semibold inline-flex items-center gap-2"><Eye size={17} style={{ color: "var(--primary)" }} /> Preview</h2>
              {previewAccount && <span className="text-xs" style={{ color: "var(--muted)" }}>{PLATFORMS[previewAccount.platform].name}</span>}
            </div>
            <div className="rounded-2xl border p-4" style={{ borderColor: "var(--border)", background: "var(--surface)" }}>
              <div className="flex items-center gap-2.5">
                <span className="w-9 h-9 rounded-full brand-gradient text-white text-xs font-bold flex items-center justify-center">
                  {(previewAccount?.account_name ?? "P").slice(0, 1).toUpperCase()}
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-semibold truncate">{previewAccount?.account_name ?? "Your account"}</p>
                  <p className="text-xs truncate" style={{ color: "var(--subtle)" }}>{previewAccount?.account_handle ?? "Select a destination to preview it here"}</p>
                </div>
                {previewPlatform && <span className="ml-auto"><PlatformBadge platform={previewPlatform} size={26} iconSize={12} rounded="rounded-lg" /></span>}
              </div>
              {(title.trim() || previewPlatform && ["reddit", "youtube", "pinterest", "medium"].includes(previewPlatform) && title.trim()) && title.trim() && (
                <p className="mt-3 font-semibold text-[0.95rem]">{title}</p>
              )}
              <p className="mt-2 text-sm leading-relaxed whitespace-pre-wrap break-words" style={{ color: previewCaption.trim() ? "var(--fg)" : "var(--subtle)" }}>
                {previewCaption.trim() || "Your caption preview will appear here as you type."}
              </p>
              {attached.length > 0 && (
                <div className={`mt-3 grid gap-1.5 ${attached.length > 1 ? "grid-cols-2" : "grid-cols-1"}`}>
                  {attached.slice(0, 4).map((m) =>
                    m.kind === "image" ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img key={m.id} src={m.url} alt={m.fileName} className="rounded-xl w-full max-h-64 object-cover border" style={{ borderColor: "var(--border)" }} />
                    ) : (
                      <video key={m.id} src={m.url} controls className="rounded-xl w-full max-h-64 border" style={{ borderColor: "var(--border)" }} />
                    )
                  )}
                </div>
              )}
              {linkUrl.trim() && /^https?:\/\/[^\s]+$/i.test(linkUrl.trim()) && (
                <div className="mt-3 rounded-xl border overflow-hidden" style={{ borderColor: "var(--border)" }}>
                  <div className="px-3 py-2 text-xs" style={{ background: "var(--surface-2)" }}>
                    <p style={{ color: "var(--subtle)" }}>LINK PREVIEW</p>
                    <p className="mt-0.5 truncate font-medium" style={{ color: "var(--fg)" }}>{linkUrl.replace(/^https?:\/\//, "").split("/")[0]}</p>
                  </div>
                  <div className="h-1 brand-gradient" />
                </div>
              )}
            </div>
            {previewPlatform && (
              <p className="mt-2.5 text-[11px] text-right tabular-nums" style={{ color: previewCaption.length > PLATFORMS[previewPlatform].charLimit ? "var(--danger)" : "var(--subtle)" }}>
                {previewCaption.length.toLocaleString()} / {PLATFORMS[previewPlatform].charLimit.toLocaleString()} characters
              </p>
            )}
          </section>
        </div>
      </div>

      {/* media library modal */}
      {libraryOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label="Media library">
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={() => setLibraryOpen(false)} />
          <div className="card-solid relative w-full max-w-3xl max-h-[85vh] overflow-y-auto scrollbar-thin p-5 animate-fade-up">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="font-[family-name:var(--font-display)] text-lg font-semibold">Media library</h2>
                <p className="text-xs" style={{ color: "var(--muted)" }}>Select files to attach to this post — or delete ones you no longer need.</p>
              </div>
              <button type="button" className="btn btn-ghost btn-sm !p-1.5" onClick={() => setLibraryOpen(false)} aria-label="Close"><X size={18} /></button>
            </div>
            {mediaLib.length === 0 ? (
              <p className="text-sm py-8 text-center" style={{ color: "var(--muted)" }}>Your library is empty. Close this window and upload a file.</p>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                {mediaLib.map((m) => {
                  const isAttached = attached.some((a) => a.id === m.id);
                  return (
                    <div key={m.id} className="rounded-xl border overflow-hidden" style={{ borderColor: isAttached ? "var(--primary)" : "var(--border)", background: "var(--surface)" }}>
                      <button type="button" className="block w-full h-28 relative" onClick={() => toggleFromLibrary(m)} aria-label={`${isAttached ? "Remove" : "Attach"} ${m.fileName}`}>
                        {m.kind === "image" ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={m.url} alt={m.fileName} className="w-full h-full object-cover" />
                        ) : (
                          <span className="w-full h-full flex items-center justify-center" style={{ background: "var(--surface-2)" }}><Film size={26} style={{ color: "var(--primary)" }} /></span>
                        )}
                        {isAttached && (
                          <span className="absolute top-1.5 right-1.5 badge badge-blue !bg-[color:var(--surface-solid)]"><CheckCircle2 size={11} /> Attached</span>
                        )}
                      </button>
                      <div className="p-2">
                        <p className="text-xs font-medium truncate">{m.fileName}</p>
                        <div className="flex items-center justify-between mt-1">
                          <span className="text-[11px]" style={{ color: "var(--subtle)" }}>{formatBytes(m.sizeBytes)}</span>
                          <button type="button" className="btn btn-ghost btn-sm !p-1" onClick={() => deleteFromLibrary(m.id)} aria-label={`Delete ${m.fileName}`} title="Delete from library">
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export function Composer() {
  return (
    <Suspense fallback={<PageLoader label="Loading composer" />}>
      <ComposerInner />
    </Suspense>
  );
}

export const _composerIcons = { Plus, ChevronLeft, ChevronRight };
