"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  Scissors, Upload, Film, Sparkles, Play, Trash2, Plus, ArrowRight, ExternalLink, Clock, AlertCircle, CheckCircle2, Info,
} from "lucide-react";
import { Alert, Spinner, ProgressBar, PageLoader } from "@/components/ui";

type Ratio = "9:16" | "1:1" | "16:9" | "source";
type Source = { id: string; url: string; name: string; duration: number; width: number; height: number };
type Clip = {
  id: string;
  title: string;
  start: number;
  end: number;
  ratio: Ratio;
  status: "idle" | "exporting" | "done" | "error";
  progress: number;
  error?: string;
  output?: { mediaId: string; url: string; fileName: string; mimeType: string };
};
type Access = { allowed: boolean; planKey: string; used: number; limit: number; maxUploadMb: number };
type LibraryItem = { id: string; fileName: string; mimeType: string; kind: "image" | "video"; sizeBytes: number; url: string };

const MIME_CANDIDATES = [
  "video/mp4;codecs=avc1.42E01E,mp4a.40.2",
  "video/mp4;codecs=avc1.42E01E,opus",
  "video/mp4;codecs=avc1,mp4a.40.2",
  "video/mp4;codecs=avc1,opus",
  "video/webm;codecs=vp9,opus",
  "video/webm;codecs=vp8,opus",
  "video/webm",
];

const RATIOS: { key: Ratio; label: string }[] = [
  { key: "9:16", label: "9:16 Reels / Shorts" },
  { key: "1:1", label: "1:1 Square" },
  { key: "16:9", label: "16:9 Wide" },
  { key: "source", label: "Keep original" },
];

function uid() {
  return Math.random().toString(36).slice(2, 10);
}

/** Some browsers report a type as supported but fail when the recorder starts, so test a real constructor. */
function pickRecorderMime(): string | null {
  if (typeof MediaRecorder === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = 32;
  canvas.height = 32;
  const tracks = [...canvas.captureStream(1).getVideoTracks()];
  let audioCtx: AudioContext | null = null;
  try {
    const AC: typeof AudioContext | undefined = window.AudioContext ?? (window as any).webkitAudioContext;
    if (AC) {
      audioCtx = new AC();
      tracks.push(...audioCtx.createMediaStreamDestination().stream.getAudioTracks());
    }
  } catch {
    /* audio is optional for the probe */
  }
  try {
    const stream = new MediaStream(tracks);
    for (const m of MIME_CANDIDATES) {
      try {
        if (!MediaRecorder.isTypeSupported(m)) continue;
        new MediaRecorder(stream, { mimeType: m });
        return m;
      } catch {
        /* keep trying */
      }
    }
    return null;
  } finally {
    tracks.forEach((t) => t.stop());
    audioCtx?.close().catch(() => {});
  }
}

/** Builds a MediaRecorder with the first candidate type that this browser can really start. */
function buildRecorder(stream: MediaStream, preferred: string | null): { rec: MediaRecorder; mime: string } | null {
  const order = preferred ? [preferred, ...MIME_CANDIDATES.filter((m) => m !== preferred)] : MIME_CANDIDATES;
  for (const m of order) {
    try {
      if (!MediaRecorder.isTypeSupported(m)) continue;
      const rec = new MediaRecorder(stream, { mimeType: m, videoBitsPerSecond: 6_000_000, audioBitsPerSecond: 128_000 });
      return { rec, mime: m };
    } catch {
      /* try the next type */
    }
  }
  return null;
}

function outputSize(ratio: Ratio, vw: number, vh: number) {
  if (ratio === "9:16") return { w: 720, h: 1280 };
  if (ratio === "1:1") return { w: 720, h: 720 };
  if (ratio === "16:9") return { w: 1280, h: 720 };
  const scale = Math.min(1, 1280 / Math.max(vw || 1280, vh || 720));
  const even = (n: number) => Math.max(2, Math.round((n * scale) / 2) * 2);
  return { w: even(vw || 1280), h: even(vh || 720) };
}

function seekTo(v: HTMLVideoElement, t: number): Promise<void> {
  return new Promise((resolve) => {
    const target = Math.max(0, Math.min(t, Math.max(0, (v.duration || 0) - 0.05)));
    if (Math.abs(v.currentTime - target) < 0.02 && v.readyState >= 2) {
      resolve();
      return;
    }
    const done = () => {
      v.removeEventListener("seeked", done);
      clearTimeout(timer);
      resolve();
    };
    const timer = setTimeout(done, 4000);
    v.addEventListener("seeked", done);
    try {
      v.currentTime = target;
    } catch {
      done();
    }
  });
}

function fmtTime(sec: number) {
  const s = Math.max(0, Math.floor(sec || 0));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, "0")}`;
}

function fmtBytes(n: number) {
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

/** Samples video frames and audio loudness, then returns an energy score for each moment. */
async function analyzeHighlights(url: string, duration: number, onProgress: (p: number) => void): Promise<{ t: number; score: number }[]> {
  const step = Math.max(0.5, Math.min(2, duration / 200));
  const n = Math.max(1, Math.floor(duration / step));
  const video = document.createElement("video");
  video.preload = "auto";
  video.muted = true;
  video.playsInline = true;
  video.src = url;
  await new Promise<void>((resolve, reject) => {
    const onReady = () => { video.removeEventListener("error", onErr); resolve(); };
    const onErr = () => { video.removeEventListener("loadedmetadata", onReady); reject(new Error("The source video could not be loaded.")); };
    video.addEventListener("loadedmetadata", onReady);
    video.addEventListener("error", onErr);
  });

  const canvas = document.createElement("canvas");
  canvas.width = 48;
  canvas.height = 27;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  const diff: number[] = [];
  let prev: Uint8ClampedArray | null = null;
  for (let i = 0; i < n; i++) {
    await seekTo(video, i * step);
    let d = 0;
    if (ctx) {
      try {
        ctx.drawImage(video, 0, 0, 48, 27);
        const data = ctx.getImageData(0, 0, 48, 27).data;
        if (prev) {
          for (let k = 0; k < data.length; k += 4) d += Math.abs(data[k] - prev[k]) + Math.abs(data[k + 1] - prev[k + 1]) + Math.abs(data[k + 2] - prev[k + 2]);
          d /= 48 * 27 * 3;
        }
        prev = data;
      } catch {
        /* frame not ready: score 0 */
      }
    }
    diff.push(d);
    if (i % 6 === 0) onProgress(Math.round((i / n) * 65));
  }
  try {
    video.removeAttribute("src");
    video.load();
  } catch {
    /* ignore */
  }

  // Audio loudness for each sample window (skipped for very long videos to save memory).
  let audio: number[] | null = null;
  if (duration <= 900) {
    try {
      const res = await fetch(url);
      if (res.ok) {
        const buf = await res.arrayBuffer();
        const AC: typeof AudioContext | undefined = window.AudioContext ?? (window as any).webkitAudioContext;
        if (AC) {
          const ac = new AC();
          try {
            const decoded = await ac.decodeAudioData(buf);
            const data = decoded.getChannelData(0);
            const sr = decoded.sampleRate;
            audio = [];
            for (let i = 0; i < n; i++) {
              const a = Math.floor(i * step * sr);
              const b = Math.min(data.length, Math.floor((i + 1) * step * sr));
              const stride = Math.max(1, Math.floor((b - a) / 4000));
              let sum = 0;
              let c = 0;
              for (let k = a; k < b; k += stride) {
                sum += data[k] * data[k];
                c++;
              }
              audio.push(c ? Math.sqrt(sum / c) : 0);
            }
          } finally {
            ac.close().catch(() => {});
          }
        }
      }
    } catch {
      audio = null;
    }
  }
  onProgress(85);

  const norm = (arr: number[]) => {
    const max = Math.max(...arr, 1e-6);
    return arr.map((v) => v / max);
  };
  const nd = norm(diff);
  const na = audio ? norm(audio) : null;
  const raw = nd.map((v, i) => (na ? 0.4 * v + 0.6 * na[i] : v));
  const win = Math.max(1, Math.round(2 / step));
  const smooth = raw.map((_, i) => {
    let s = 0;
    let c = 0;
    for (let k = Math.max(0, i - win); k <= Math.min(n - 1, i + win); k++) {
      s += raw[k];
      c++;
    }
    return s / c;
  });
  onProgress(100);
  return smooth.map((score, i) => ({ t: (i + 0.5) * step, score }));
}

export function ClipperClient({ planKey }: { planKey: string }) {
  const [access, setAccess] = useState<Access | null>(null);
  const [accessError, setAccessError] = useState<string | null>(null);
  const [library, setLibrary] = useState<LibraryItem[]>([]);
  const [source, setSource] = useState<Source | null>(null);
  const [uploadingSource, setUploadingSource] = useState(false);
  const [sourceError, setSourceError] = useState<string | null>(null);
  const [clips, setClips] = useState<Clip[]>([]);
  const [previewClipId, setPreviewClipId] = useState<string | null>(null);
  const [busyClipId, setBusyClipId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ kind: "error" | "success" | "info"; text: string } | null>(null);
  const [autoCount, setAutoCount] = useState(3);
  const [autoLength, setAutoLength] = useState(30);
  const [autoRatio, setAutoRatio] = useState<Ratio>("9:16");
  const [autoBusy, setAutoBusy] = useState(false);
  const [autoProgress, setAutoProgress] = useState(0);
  const previewRef = useRef<HTMLVideoElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const recorderMime = useRef<string | null>(null);

  const loadAccess = useCallback(async () => {
    try {
      const res = await fetch("/api/clipper");
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "Could not check your plan.");
      setAccess(data);
      setAccessError(null);
    } catch (e: any) {
      setAccessError(e?.message ?? "Could not check your plan.");
    }
  }, []);

  const loadLibrary = useCallback(async () => {
    try {
      const res = await fetch("/api/media");
      if (!res.ok) return;
      const data = await res.json();
      setLibrary((data.media ?? []).filter((m: LibraryItem) => m.kind === "video"));
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    loadAccess();
    loadLibrary();
    recorderMime.current = pickRecorderMime();
  }, [loadAccess, loadLibrary]);

  function patchClip(id: string, patch: Partial<Clip>) {
    setClips((prev) => prev.map((c) => (c.id === id ? { ...c, ...patch } : c)));
  }

  async function loadSource(item: { id: string; url: string; name: string }) {
    setSourceError(null);
    setNotice(null);
    try {
      const probe = document.createElement("video");
      probe.preload = "metadata";
      probe.muted = true;
      probe.src = item.url;
      await new Promise<void>((resolve, reject) => {
        const onReady = () => { probe.removeEventListener("error", onErr); resolve(); };
        const onErr = () => { probe.removeEventListener("loadedmetadata", onReady); reject(new Error("This file is not a video your browser can play. Use MP4, MOV or WEBM.")); };
        probe.addEventListener("loadedmetadata", onReady);
        probe.addEventListener("error", onErr);
      });
      const duration = Number.isFinite(probe.duration) ? probe.duration : 0;
      if (duration < 2) throw new Error("This video is too short to clip.");
      setSource({ id: item.id, url: item.url, name: item.name, duration, width: probe.videoWidth, height: probe.videoHeight });
      setClips([]);
      setPreviewClipId(null);
    } catch (e: any) {
      setSource(null);
      setSourceError(e?.message ?? "The video could not be loaded.");
    }
  }

  async function onSourceFile(file: File) {
    setSourceError(null);
    setNotice(null);
    const okType = ["video/mp4", "video/quicktime", "video/webm"].includes((file.type || "").toLowerCase()) || /\.(mp4|mov|m4v|webm)$/i.test(file.name);
    if (!okType) {
      setSourceError("Choose an MP4, MOV or WEBM video.");
      return;
    }
    setUploadingSource(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/media", { method: "POST", body: fd });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "The video could not be uploaded.");
      await loadLibrary();
      await loadSource({ id: data.media.id, url: data.media.url, name: data.media.fileName });
    } catch (e: any) {
      setSourceError(e?.message ?? "The video could not be uploaded.");
    } finally {
      setUploadingSource(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  function addClipAt(start: number, end: number, title: string, ratio: Ratio = "9:16"): Clip {
    const max = source?.duration ?? 0;
    let s = Math.max(0, Math.min(start, Math.max(0, max - 1)));
    let e = Math.max(s + 1, Math.min(end, max));
    if (e - s > Math.max(1, max - s)) e = max;
    return { id: uid(), title, start: Math.round(s * 10) / 10, end: Math.round(e * 10) / 10, ratio, status: "idle", progress: 0 };
  }

  function addClipAtPlayhead() {
    if (!source) return;
    const t = previewRef.current?.currentTime ?? 0;
    const clip = addClipAt(t, t + 15, `Clip ${clips.length + 1}`);
    setClips((prev) => [...prev, clip]);
  }

  function updateClip(id: string, patch: Partial<Clip>) {
    setClips((prev) => prev.map((c) => {
      if (c.id !== id) return c;
      const next = { ...c, ...patch };
      if (typeof patch.start === "number" || typeof patch.end === "number") {
        next.start = Math.max(0, Math.min(next.start, (source?.duration ?? 0) - 1));
        next.end = Math.max(next.start + 0.5, Math.min(next.end, source?.duration ?? 0));
        next.start = Math.round(next.start * 10) / 10;
        next.end = Math.round(next.end * 10) / 10;
        if (next.status === "done") {
          next.status = "idle";
          next.progress = 0;
          next.output = undefined;
        }
      }
      if (patch.ratio && c.ratio !== patch.ratio && next.status === "done") {
        next.status = "idle";
        next.progress = 0;
        next.output = undefined;
      }
      return next;
    }));
  }

  function removeClip(id: string) {
    if (busyClipId === id) return;
    setClips((prev) => prev.filter((c) => c.id !== id));
    if (previewClipId === id) setPreviewClipId(null);
  }

  async function previewClip(clip: Clip) {
    const v = previewRef.current;
    if (!v) return;
    v.pause();
    await seekTo(v, clip.start);
    setPreviewClipId(clip.id);
    v.play().catch(() => {});
  }

  function onPreviewTimeUpdate() {
    const v = previewRef.current;
    if (!v || !previewClipId) return;
    const clip = clips.find((c) => c.id === previewClipId);
    if (clip && v.currentTime >= clip.end) {
      v.pause();
      setPreviewClipId(null);
    }
  }

  async function autoCapture() {
    if (!source || autoBusy) return;
    setAutoBusy(true);
    setAutoProgress(0);
    setNotice(null);
    try {
      const clipLen = Math.min(autoLength, Math.max(3, source.duration));
      const samples = await analyzeHighlights(source.url, source.duration, setAutoProgress);
      const wanted = Math.max(1, Math.min(autoCount, Math.floor(source.duration / Math.max(2, clipLen * 0.6)) || 1));
      const picked: number[] = [];
      const sep = Math.max(2, clipLen * 0.75);
      for (const s of [...samples].sort((a, b) => b.score - a.score)) {
        if (picked.length >= wanted) break;
        if (picked.every((p) => Math.abs(p - s.t) >= sep)) picked.push(s.t);
      }
      if (picked.length === 0) throw new Error("No highlights could be found in this video. Add a clip by hand instead.");
      picked.sort((a, b) => a - b);
      const newClips = picked.map((center, i) => {
        const start = Math.max(0, Math.min(center - clipLen / 2, source.duration - clipLen));
        return addClipAt(start, Math.min(source.duration, start + clipLen), `Auto clip ${i + 1}`, autoRatio);
      });
      setClips((prev) => [...prev, ...newClips]);
      setNotice({ kind: "success", text: `Auto-capture found ${newClips.length} highlight${newClips.length === 1 ? "" : "s"}. Preview each clip, change its start or end, then export it.` });
    } catch (e: any) {
      setNotice({ kind: "error", text: e?.message ?? "Auto-capture failed. Add a clip by hand instead." });
    } finally {
      setAutoBusy(false);
      setAutoProgress(0);
    }
  }

  async function exportClip(clip: Clip, index: number) {
    if (!source || !access?.allowed || busyClipId) return;
    if (!recorderMime.current) recorderMime.current = pickRecorderMime();
    if (!recorderMime.current) {
      patchClip(clip.id, { status: "error", error: "This browser cannot record video clips. Use a recent Chrome, Edge, Firefox or Safari." });
      return;
    }
    if (clip.end - clip.start < 1) {
      patchClip(clip.id, { status: "error", error: "A clip must be at least 1 second long." });
      return;
    }
    if (access && access.used >= access.limit) {
      patchClip(clip.id, { status: "error", error: `You have used all ${access.limit} video clips for this month.` });
      return;
    }
    setNotice(null);
    setBusyClipId(clip.id);
    patchClip(clip.id, { status: "exporting", progress: 0, error: undefined });
    let audioCtx: AudioContext | null = null;
    let v: HTMLVideoElement | null = null;
    let canvasStream: MediaStream | null = null;
    try {
      v = document.createElement("video");
      v.preload = "auto";
      v.playsInline = true;
      v.src = source.url;
      await new Promise<void>((resolve, reject) => {
        const onReady = () => { v!.removeEventListener("error", onErr); resolve(); };
        const onErr = () => { v!.removeEventListener("loadedmetadata", onReady); reject(new Error("The source video could not be loaded.")); };
        v!.addEventListener("loadedmetadata", onReady);
        v!.addEventListener("error", onErr);
      });
      const vw = v.videoWidth || source.width;
      const vh = v.videoHeight || source.height;
      const { w: outW, h: outH } = outputSize(clip.ratio, vw, vh);
      const canvas = document.createElement("canvas");
      canvas.width = outW;
      canvas.height = outH;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Your browser could not prepare the video canvas.");
      const scale = Math.max(outW / vw, outH / vh);
      const sw = outW / scale;
      const sh = outH / scale;
      const sx = (vw - sw) / 2;
      const sy = (vh - sh) / 2;
      const draw = () => {
        try {
          ctx.drawImage(v!, sx, sy, sw, sh, 0, 0, outW, outH);
        } catch {
          /* frame not ready */
        }
      };

      let audioTracks: MediaStreamTrack[] = [];
      const AC: typeof AudioContext | undefined = window.AudioContext ?? (window as any).webkitAudioContext;
      if (AC) {
        try {
          audioCtx = new AC();
          const srcNode = audioCtx.createMediaElementSource(v);
          const dest = audioCtx.createMediaStreamDestination();
          srcNode.connect(dest);
          srcNode.connect(audioCtx.destination);
          audioTracks = dest.stream.getAudioTracks();
          await audioCtx.resume().catch(() => {});
        } catch {
          audioCtx = null;
          audioTracks = [];
        }
      }

      canvasStream = canvas.captureStream(30);
      const stream = new MediaStream([...canvasStream.getVideoTracks(), ...audioTracks]);
      const built = buildRecorder(stream, recorderMime.current);
      if (!built) {
        recorderMime.current = null;
        throw new Error("This browser cannot record this clip type. Use a recent Chrome, Edge, Firefox or Safari.");
      }
      const { rec, mime } = built;
      recorderMime.current = mime;
      const chunks: BlobPart[] = [];
      rec.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) chunks.push(e.data);
      };
      const stopped = new Promise<void>((resolve) => {
        rec.onstop = () => resolve();
      });

      draw();
      await seekTo(v, clip.start);
      draw();
      rec.start(250);
      let drawing = true;
      const drawLoop = () => {
        if (!drawing) return;
        draw();
        requestAnimationFrame(drawLoop);
      };
      requestAnimationFrame(drawLoop);
      await v.play();

      const length = clip.end - clip.start;
      await new Promise<void>((resolve) => {
        let last = -1;
        const tick = () => {
          if (!v) {
            resolve();
            return;
          }
          if (v.currentTime >= clip.end || v.ended) {
            resolve();
            return;
          }
          const pct = Math.max(0, Math.min(99, Math.round(((v.currentTime - clip.start) / length) * 100)));
          if (pct !== last) {
            last = pct;
            patchClip(clip.id, { progress: pct });
          }
          requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      });
      v.pause();
      await new Promise((r) => setTimeout(r, 250));
      drawing = false;
      rec.stop();
      await stopped;

      const baseMime = mime.split(";")[0];
      const blob = new Blob(chunks, { type: baseMime });
      if (blob.size === 0) throw new Error("The recording produced an empty file. Try again.");

      // Reserve one clip only after the recording exists, so a failed export does not use an allowance.
      const reserve = await fetch("/api/clipper", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clipLabel: clip.title, durationSeconds: Math.round((clip.end - clip.start) * 10) / 10, sourceMediaId: source.id }),
      });
      const reserveData = await reserve.json().catch(() => ({}));
      if (!reserve.ok) throw new Error(reserveData.error ?? "The clip could not be saved.");
      if (reserveData.usage) setAccess((a) => (a ? { ...a, used: reserveData.usage.used, limit: reserveData.usage.limit } : a));

      const ext = baseMime.includes("mp4") ? "mp4" : "webm";
      const baseName = source.name.replace(/\.[a-zA-Z0-9]+$/, "") || "video";
      const fileName = `${baseName}-clip-${index + 1}.${ext}`;
      const fd = new FormData();
      fd.append("file", new File([blob], fileName, { type: baseMime }));
      const up = await fetch("/api/media", { method: "POST", body: fd });
      const upData = await up.json().catch(() => ({}));
      if (!up.ok) throw new Error(upData.error ?? "The clip could not be saved to your media library.");
      patchClip(clip.id, {
        status: "done",
        progress: 100,
        output: { mediaId: upData.media.id, url: upData.media.url, fileName: upData.media.fileName, mimeType: upData.media.mimeType },
      });
    } catch (e: any) {
      patchClip(clip.id, { status: "error", error: e?.message ?? "The clip could not be exported." });
    } finally {
      try {
        canvasStream?.getTracks().forEach((t) => t.stop());
      } catch {
        /* ignore */
      }
      try {
        if (v) {
          v.pause();
          v.removeAttribute("src");
          v.load();
        }
      } catch {
        /* ignore */
      }
      try {
        if (audioCtx) await audioCtx.close();
      } catch {
        /* ignore */
      }
      setBusyClipId(null);
    }
  }

  if (!access && !accessError) return <PageLoader label="Loading Video Clipper" />;

  if (accessError) {
    return (
      <div className="space-y-4">
        <Alert kind="error" title="Video Clipper unavailable">{accessError}</Alert>
      </div>
    );
  }

  const allowed = Boolean(access?.allowed);
  if (!allowed) {
    return (
      <div className="space-y-5">
        <div>
          <h1 className="font-[family-name:var(--font-display)] text-2xl sm:text-3xl font-bold tracking-tight">Video Clipper</h1>
          <p className="mt-1 text-sm" style={{ color: "var(--muted)" }}>Cut long videos into short reels and let auto-capture find the best moments.</p>
        </div>
        <div className="card p-8 text-center max-w-xl mx-auto">
          <div className="w-12 h-12 rounded-2xl brand-gradient text-white flex items-center justify-center mx-auto"><Scissors size={22} /></div>
          <h2 className="mt-4 font-[family-name:var(--font-display)] text-xl font-semibold">Video Clipper is a Pro feature</h2>
          <p className="mt-2 text-sm leading-relaxed" style={{ color: "var(--muted)" }}>
            Upgrade to Pro to cut long videos into short reels, crop them to 9:16, 1:1 or 16:9, and auto-capture highlight clips. Each exported clip is saved to your media library and counts against your monthly clip allowance.
          </p>
          <Link href="/dashboard/billing" className="btn btn-primary mt-5">Upgrade to Pro <ArrowRight size={15} /></Link>
          <p className="mt-3 text-xs" style={{ color: "var(--subtle)" }}>Your plan: {planKey === "pro" ? "Pro" : "Free"}.</p>
        </div>
      </div>
    );
  }

  const remaining = access ? Math.max(0, access.limit - access.used) : 0;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-[family-name:var(--font-display)] text-2xl sm:text-3xl font-bold tracking-tight inline-flex items-center gap-2">
            <Scissors size={24} style={{ color: "var(--primary)" }} /> Video Clipper
          </h1>
          <p className="mt-1 text-sm" style={{ color: "var(--muted)" }}>Upload a long video. Cut short clips for Reels, Shorts and TikTok. Or let auto-capture pick the highlights.</p>
        </div>
        <div className="badge badge-violet">Pro · {access?.used}/{access?.limit} clips this month</div>
      </div>

      {notice && (
        <Alert kind={notice.kind === "success" ? "success" : notice.kind === "info" ? "info" : "error"} onClose={() => setNotice(null)}>
          {notice.text}
        </Alert>
      )}

      {/* source */}
      <section className="card p-5">
        <h2 className="font-[family-name:var(--font-display)] font-semibold inline-flex items-center gap-2 mb-4"><Film size={17} style={{ color: "var(--primary)" }} /> 1. Choose a long video</h2>
        {sourceError && <div className="mb-3"><Alert kind="error" onClose={() => setSourceError(null)}>{sourceError}</Alert></div>}
        <div className="grid md:grid-cols-[1fr_auto] gap-4 items-end">
          <div>
            <label className="label" htmlFor="clip-source-lib">Pick a video from your media library</label>
            <select
              id="clip-source-lib"
              className="input"
              value={source?.id ?? ""}
              disabled={uploadingSource || Boolean(busyClipId)}
              onChange={(e) => {
                const item = library.find((m) => m.id === e.target.value);
                if (item) loadSource({ id: item.id, url: item.url, name: item.fileName });
                else setSource(null);
              }}
            >
              <option value="">— Choose a video —</option>
              {library.map((m) => (
                <option key={m.id} value={m.id}>{m.fileName} · {fmtBytes(m.sizeBytes)}</option>
              ))}
            </select>
            <p className="mt-1.5 text-xs" style={{ color: "var(--subtle)" }}>Videos you already uploaded to this workspace appear here.</p>
          </div>
          <div>
            <button type="button" className="btn btn-primary" onClick={() => fileRef.current?.click()} disabled={uploadingSource || Boolean(busyClipId)}>
              {uploadingSource ? <Spinner /> : <Upload size={15} />} {uploadingSource ? "Uploading…" : "Upload a video"}
            </button>
            <input ref={fileRef} type="file" className="hidden" accept="video/mp4,video/quicktime,video/webm,.mp4,.mov,.m4v,.webm" onChange={(e) => e.target.files?.[0] && onSourceFile(e.target.files[0])} />
          </div>
        </div>
        {source && (
          <p className="mt-3 text-xs inline-flex items-center gap-1.5" style={{ color: "var(--muted)" }}>
            <Info size={12} /> {source.name} · {fmtTime(source.duration)} · {source.width}×{source.height}
          </p>
        )}
      </section>

      {source && (
        <div className="grid xl:grid-cols-[1fr_1fr] gap-5 items-start">
          {/* left: preview + auto capture */}
          <div className="space-y-5 min-w-0">
            <section className="card p-5">
              <h2 className="font-[family-name:var(--font-display)] font-semibold inline-flex items-center gap-2 mb-3"><Play size={17} style={{ color: "var(--primary)" }} /> 2. Preview and mark clips</h2>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <video
                ref={previewRef}
                src={source.url}
                controls
                playsInline
                preload="metadata"
                className="w-full max-h-[420px] rounded-xl bg-black"
                onTimeUpdate={onPreviewTimeUpdate}
              />
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs" style={{ color: "var(--subtle)" }}>Play the video, pause where a good clip starts, then press the button.</p>
                <button type="button" className="btn btn-secondary btn-sm" onClick={addClipAtPlayhead} disabled={Boolean(busyClipId)}>
                  <Plus size={14} /> Add 15s clip at playhead
                </button>
              </div>
            </section>

            <section className="card p-5">
              <h2 className="font-[family-name:var(--font-display)] font-semibold inline-flex items-center gap-2 mb-1"><Sparkles size={17} style={{ color: "var(--primary-2)" }} /> Auto-capture highlights</h2>
              <p className="text-xs mb-4" style={{ color: "var(--muted)" }}>
                PostBridge scans the video frames and the sound track for the strongest moments, then adds short clips around them. You can change each clip before you export it.
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div>
                  <label className="label" htmlFor="auto-count">How many clips</label>
                  <select id="auto-count" className="input" value={autoCount} onChange={(e) => setAutoCount(Number(e.target.value))} disabled={autoBusy || Boolean(busyClipId)}>
                    {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}</option>)}
                  </select>
                </div>
                <div>
                  <label className="label" htmlFor="auto-len">Clip length</label>
                  <select id="auto-len" className="input" value={autoLength} onChange={(e) => setAutoLength(Number(e.target.value))} disabled={autoBusy || Boolean(busyClipId)}>
                    {[15, 30, 45, 60].map((n) => <option key={n} value={n}>{n} seconds</option>)}
                  </select>
                </div>
                <div>
                  <label className="label" htmlFor="auto-ratio">Crop</label>
                  <select id="auto-ratio" className="input" value={autoRatio} onChange={(e) => setAutoRatio(e.target.value as Ratio)} disabled={autoBusy || Boolean(busyClipId)}>
                    {RATIOS.map((r) => <option key={r.key} value={r.key}>{r.label}</option>)}
                  </select>
                </div>
              </div>
              {autoBusy && (
                <div className="mt-4">
                  <div className="flex items-center justify-between text-xs mb-1.5" style={{ color: "var(--muted)" }}>
                    <span className="inline-flex items-center gap-1.5"><Spinner /> Scanning the video for highlights…</span>
                    <span className="tabular-nums">{autoProgress}%</span>
                  </div>
                  <ProgressBar value={autoProgress} max={100} />
                </div>
              )}
              <button type="button" className="btn btn-primary mt-4 w-full" onClick={autoCapture} disabled={autoBusy || Boolean(busyClipId)}>
                {autoBusy ? <Spinner /> : <Sparkles size={15} />} {autoBusy ? "Scanning…" : "Auto-capture clips"}
              </button>
            </section>
          </div>

          {/* right: clip list */}
          <div className="space-y-4 min-w-0">
            <section className="card p-5">
              <div className="flex items-center justify-between mb-1">
                <h2 className="font-[family-name:var(--font-display)] font-semibold inline-flex items-center gap-2"><Scissors size={17} style={{ color: "var(--primary)" }} /> 3. Clips</h2>
                <span className="badge">{clips.length} clip{clips.length === 1 ? "" : "s"}</span>
              </div>
              <p className="text-xs mb-4" style={{ color: "var(--muted)" }}>
                Export records the clip in real time (a 30-second clip takes about 30 seconds). Keep this tab open while it runs. Each clip is saved to your media library.
              </p>

              {clips.length === 0 ? (
                <div className="rounded-xl border border-dashed p-6 text-center text-sm" style={{ borderColor: "var(--border-strong)", color: "var(--muted)" }}>
                  No clips yet. Add one at the playhead, or use auto-capture.
                </div>
              ) : (
                <ul className="space-y-3">
                  {clips.map((clip, i) => {
                    const busy = Boolean(busyClipId);
                    const isExporting = clip.status === "exporting";
                    const len = Math.max(0, clip.end - clip.start);
                    return (
                      <li key={clip.id} className="rounded-xl border p-3.5" style={{ borderColor: clip.status === "error" ? "color-mix(in srgb, var(--danger) 45%, transparent)" : "var(--border)", background: "var(--surface)" }}>
                        <div className="flex items-center gap-2">
                          <input
                            className="input !py-1.5 text-sm font-semibold flex-1"
                            value={clip.title}
                            maxLength={80}
                            disabled={isExporting}
                            onChange={(e) => updateClip(clip.id, { title: e.target.value })}
                            aria-label={`Clip ${i + 1} title`}
                          />
                          <button type="button" className="btn btn-ghost btn-sm !p-1.5" onClick={() => removeClip(clip.id)} disabled={busy} aria-label={`Remove clip ${i + 1}`}>
                            <Trash2 size={14} />
                          </button>
                        </div>

                        <div className="grid grid-cols-3 gap-2 mt-2.5">
                          <div>
                            <label className="label !mb-1 !text-[11px]" htmlFor={`${clip.id}-start`}>Start (sec)</label>
                            <input id={`${clip.id}-start`} className="input !py-1.5 text-sm" type="number" min={0} max={source.duration} step={0.1} value={clip.start} disabled={isExporting} onChange={(e) => updateClip(clip.id, { start: Number(e.target.value) || 0 })} />
                          </div>
                          <div>
                            <label className="label !mb-1 !text-[11px]" htmlFor={`${clip.id}-end`}>End (sec)</label>
                            <input id={`${clip.id}-end`} className="input !py-1.5 text-sm" type="number" min={0} max={source.duration} step={0.1} value={clip.end} disabled={isExporting} onChange={(e) => updateClip(clip.id, { end: Number(e.target.value) || 0 })} />
                          </div>
                          <div>
                            <label className="label !mb-1 !text-[11px]" htmlFor={`${clip.id}-ratio`}>Crop</label>
                            <select id={`${clip.id}-ratio`} className="input !py-1.5 text-sm" value={clip.ratio} disabled={isExporting} onChange={(e) => updateClip(clip.id, { ratio: e.target.value as Ratio })}>
                              {RATIOS.map((r) => <option key={r.key} value={r.key}>{r.key === "source" ? "Original" : r.key}</option>)}
                            </select>
                          </div>
                        </div>

                        <p className="mt-2 text-xs inline-flex items-center gap-1.5" style={{ color: "var(--muted)" }}>
                          <Clock size={12} /> {fmtTime(clip.start)} → {fmtTime(clip.end)} · {len.toFixed(1)}s
                        </p>

                        <div className="mt-3 flex flex-wrap gap-2">
                          <button type="button" className="btn btn-secondary btn-sm" onClick={() => previewClip(clip)} disabled={isExporting}>
                            <Play size={13} /> Preview {previewClipId === clip.id ? "· playing" : "clip"}
                          </button>
                          <button type="button" className="btn btn-primary btn-sm" onClick={() => exportClip(clip, i)} disabled={busy || clip.status === "done"}>
                            {isExporting ? <Spinner /> : <Scissors size={13} />} {isExporting ? `Exporting ${clip.progress}%` : clip.status === "done" ? "Exported" : clip.output ? "Export again" : "Export clip"}
                          </button>
                        </div>

                        {isExporting && (
                          <div className="mt-2.5">
                            <ProgressBar value={clip.progress} max={100} />
                          </div>
                        )}

                        {clip.status === "error" && (
                          <p className="mt-2 text-xs flex gap-1.5" style={{ color: "var(--danger)" }}><AlertCircle size={13} className="shrink-0 mt-0.5" /> {clip.error}</p>
                        )}

                        {clip.status === "done" && clip.output && (
                          <div className="mt-3 rounded-lg border p-2.5" style={{ borderColor: "color-mix(in srgb, var(--success) 40%, transparent)", background: "color-mix(in srgb, var(--success) 7%, transparent)" }}>
                            <p className="text-xs inline-flex items-center gap-1.5 font-medium" style={{ color: "var(--success)" }}>
                              <CheckCircle2 size={13} /> Saved to your media library: {clip.output.fileName}
                            </p>
                            <div className="mt-2 flex flex-wrap gap-2">
                              <Link href={`/dashboard/create?media=${clip.output.mediaId}`} className="btn btn-primary btn-sm">
                                Use in a post <ArrowRight size={13} />
                              </Link>
                              <a href={clip.output.url} target="_blank" rel="noreferrer noopener" className="btn btn-secondary btn-sm">
                                <ExternalLink size={13} /> Open clip
                              </a>
                            </div>
                            {clip.output.mimeType === "video/webm" && (
                              <p className="mt-2 text-[11px]" style={{ color: "var(--muted)" }}>
                                This browser saved a WEBM file. Some networks (Instagram, TikTok, YouTube, X) need MP4. For MP4, export from Chrome, Edge or Safari.
                              </p>
                            )}
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}

              <p className="mt-4 text-xs" style={{ color: "var(--subtle)" }}>
                Monthly clips left: <strong style={{ color: "var(--fg)" }}>{remaining}</strong> of {access?.limit}. Clips you export are kept in the media library and can be removed from there.
              </p>
            </section>
          </div>
        </div>
      )}
    </div>
  );
}
