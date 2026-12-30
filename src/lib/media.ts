import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { all, get, mediaDir, run, nowIso } from "./db";
import { newId } from "./crypto";
import { MIME_TO_EXTENSION, ALLOWED_MEDIA_MIME_TYPES } from "./platforms";
import { HttpError } from "./http";
import { getPlan } from "./entitlements";

/** Detect the real file type from magic bytes so a renamed file cannot bypass validation. */
export function sniffMime(buffer: Buffer): string | null {
  if (buffer.length < 12) return null;
  const hex = buffer.subarray(0, 12).toString("hex");
  if (hex.startsWith("ffd8ff")) return "image/jpeg";
  if (hex.startsWith("89504e470d0a1a0a")) return "image/png";
  if (buffer.subarray(0, 6).toString("ascii") === "GIF87a" || buffer.subarray(0, 6).toString("ascii") === "GIF89a") return "image/gif";
  if (buffer.subarray(0, 4).toString("ascii") === "RIFF" && buffer.subarray(8, 12).toString("ascii") === "WEBP") return "image/webp";
  if (buffer.subarray(4, 8).toString("ascii") === "ftyp") {
    const brand = buffer.subarray(8, 12).toString("ascii");
    if (brand.startsWith("qt")) return "video/quicktime";
    return "video/mp4";
  }
  return null;
}

export type StoredMedia = {
  id: string;
  workspaceId: string;
  fileName: string;
  mimeType: string;
  kind: "image" | "video";
  sizeBytes: number;
  storagePath: string;
};

export type MediaRecord = {
  id: string;
  workspace_id: string;
  post_id: string | null;
  uploaded_by: string | null;
  file_name: string;
  mime_type: string;
  kind: "image" | "video";
  size_bytes: number;
  storage_path: string;
  created_at: string;
  deleted_at: string | null;
};

export function sanitizeFileName(name: string): string {
  const base = path.basename(name || "file").replace(/[^a-zA-Z0-9._ -]/g, "_").replace(/\s+/g, " ").trim();
  return (base || "file").slice(0, 120);
}

export async function storeUploadedMedia(params: {
  workspaceId: string;
  userId: string;
  file: File;
  planKey: "free" | "pro";
}): Promise<StoredMedia> {
  const { workspaceId, userId, file, planKey } = params;
  const plan = getPlan(planKey);
  const hardMax = Math.max(plan.maxUploadMb, 1) * 1024 * 1024;

  if (!file || typeof file.arrayBuffer !== "function") {
    throw new HttpError("No file was uploaded.", 400, "no_file");
  }
  if (file.size === 0) throw new HttpError("The file is empty.", 400, "empty_file");
  if (file.size > hardMax) {
    throw new HttpError(`File is too large. Your plan allows uploads up to ${plan.maxUploadMb} MB.`, 413, "file_too_large");
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  const sniffed = sniffMime(buffer);
  if (!sniffed || !ALLOWED_MEDIA_MIME_TYPES.includes(sniffed)) {
    throw new HttpError("Unsupported file type. Upload JPG, PNG, WEBP, GIF, MP4 or MOV.", 415, "unsupported_type");
  }
  const declared = (file.type || "").toLowerCase();
  // If the browser declared a type, it must agree with the real bytes (mov/mp4 share the ISO-BMFF container).
  if (declared && declared !== sniffed) {
    const videoPair = ["video/mp4", "video/quicktime"].includes(declared) && ["video/mp4", "video/quicktime"].includes(sniffed);
    if (!videoPair) throw new HttpError("File content does not match its declared type.", 415, "type_mismatch");
  }

  const kind: "image" | "video" = sniffed.startsWith("image/") ? "image" : "video";
  const id = newId("med");
  const ext = MIME_TO_EXTENSION[sniffed];
  const dir = path.join(mediaDir(), workspaceId);
  fs.mkdirSync(dir, { recursive: true });
  const storagePath = path.join(workspaceId, `${id}.${ext}`);
  fs.writeFileSync(path.join(mediaDir(), storagePath), buffer, { mode: 0o600 });

  const fileName = sanitizeFileName(file.name);
  run(
    `INSERT INTO media_assets (id, workspace_id, uploaded_by, file_name, mime_type, kind, size_bytes, storage_path)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [id, workspaceId, userId, fileName, sniffed, kind, file.size, storagePath]
  );

  return { id, workspaceId, fileName, mimeType: sniffed, kind, sizeBytes: file.size, storagePath };
}

export function readMediaFile(storagePath: string): Buffer | null {
  const root = path.resolve(mediaDir());
  const full = path.resolve(root, storagePath);
  if (!full.startsWith(root + path.sep)) return null;
  if (!fs.existsSync(full)) return null;
  return fs.readFileSync(full);
}

export function deleteMediaFile(storagePath: string) {
  const root = path.resolve(mediaDir());
  const full = path.resolve(root, storagePath);
  if (full.startsWith(root + path.sep) && fs.existsSync(full)) {
    fs.rmSync(full, { force: true });
  }
}

export function getMediaForWorkspace(workspaceId: string, ids: string[]): MediaRecord[] {
  if (ids.length === 0) return [];
  const placeholders = ids.map(() => "?").join(",");
  const rows = all<MediaRecord>(
    `SELECT * FROM media_assets WHERE workspace_id = ? AND deleted_at IS NULL AND id IN (${placeholders})`,
    [workspaceId, ...ids]
  );
  // preserve requested order
  const byId = new Map(rows.map((r) => [r.id, r]));
  return ids.map((id) => byId.get(id)).filter(Boolean) as MediaRecord[];
}

export function softDeleteMedia(workspaceId: string, mediaId: string): boolean {
  const res = run(
    `UPDATE media_assets SET deleted_at = ?, post_id = NULL WHERE id = ? AND workspace_id = ? AND deleted_at IS NULL`,
    [nowIso(), mediaId, workspaceId]
  );
  return res.changes > 0;
}

/* ------------------------------------------------------------------ */
/* Signed public URLs (short-lived) for networks that fetch media URLs */
/* ------------------------------------------------------------------ */
function signingSecret(): string {
  return process.env.AUTH_SECRET || "postbridge-dev-secret";
}

export function signMediaToken(assetId: string, exp: number): string {
  return crypto.createHmac("sha256", signingSecret()).update(`${assetId}.${exp}`).digest("base64url");
}

export function appBaseUrl(): string {
  return (process.env.APP_URL || "http://localhost:3000").replace(/\/$/, "");
}

export function signedMediaUrl(assetId: string, ttlSeconds = 3600): string {
  const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
  return `${appBaseUrl()}/api/media/public/${assetId}?exp=${exp}&sig=${signMediaToken(assetId, exp)}`;
}

export function verifyMediaSignature(assetId: string, exp: number, sig: string): boolean {
  if (!Number.isFinite(exp) || exp * 1000 < Date.now()) return false;
  const expected = signMediaToken(assetId, exp);
  const a = Buffer.from(expected);
  const b = Buffer.from(sig);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export function getActiveMediaById(assetId: string): MediaRecord | undefined {
  return get<MediaRecord>(`SELECT * FROM media_assets WHERE id = ? AND deleted_at IS NULL`, [assetId]);
}
