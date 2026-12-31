import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { all, filesBucket, get, mediaDir, run, nowIso } from "./db";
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
  if (hex.startsWith("1a45dfa3")) return "video/webm";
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

/* ------------------------------------------------------------------ */
/* File storage: R2 bucket FILES on Workers, data/media/ on local Node */
/* ------------------------------------------------------------------ */
async function putMediaFile(storagePath: string, buffer: Buffer, contentType: string) {
  const bucket = filesBucket();
  if (bucket) {
    await bucket.put(storagePath, buffer, { httpMetadata: { contentType } });
    return;
  }
  const root = path.resolve(mediaDir());
  const full = path.resolve(root, path.join(path.dirname(storagePath), path.basename(storagePath)));
  if (!full.startsWith(root + path.sep)) throw new HttpError("Invalid media path.", 400, "invalid_path");
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, buffer, { mode: 0o600 });
}

export async function storeUploadedMedia(params: {
  workspaceId: string;
  userId: string;
  file: File;
  planKey: "free" | "pro";
}): Promise<StoredMedia> {
  const { workspaceId, userId, file, planKey } = params;
  const plan = await getPlan(planKey);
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
    throw new HttpError("Unsupported file type. Upload JPG, PNG, WEBP, GIF, MP4, MOV or WEBM.", 415, "unsupported_type");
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
  const storagePath = `${workspaceId}/${id}.${ext}`;
  await putMediaFile(storagePath, buffer, sniffed);

  const fileName = sanitizeFileName(file.name);
  await run(
    `INSERT INTO media_assets (id, workspace_id, uploaded_by, file_name, mime_type, kind, size_bytes, storage_path)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [id, workspaceId, userId, fileName, sniffed, kind, file.size, storagePath]
  );

  return { id, workspaceId, fileName, mimeType: sniffed, kind, sizeBytes: file.size, storagePath };
}

export async function readMediaFile(storagePath: string): Promise<Buffer | null> {
  const bucket = filesBucket();
  if (bucket) {
    const object = await bucket.get(storagePath);
    if (!object) return null;
    return Buffer.from(await object.arrayBuffer());
  }
  const root = path.resolve(mediaDir());
  const full = path.resolve(root, storagePath);
  if (!full.startsWith(root + path.sep)) return null;
  if (!fs.existsSync(full)) return null;
  return fs.readFileSync(full);
}

export async function deleteMediaFile(storagePath: string) {
  const bucket = filesBucket();
  if (bucket) {
    await bucket.delete(storagePath);
    return;
  }
  const root = path.resolve(mediaDir());
  const full = path.resolve(root, storagePath);
  if (full.startsWith(root + path.sep) && fs.existsSync(full)) {
    fs.rmSync(full, { force: true });
  }
}

/** Removes every stored file of a workspace (used when an account or workspace is deleted). */
export async function deleteWorkspaceMediaFiles(workspaceId: string) {
  const bucket = filesBucket();
  if (bucket) {
    const list = await bucket.list({ prefix: `${workspaceId}/` });
    const keys = list.objects.map((o) => o.key);
    if (keys.length) await bucket.delete(keys);
    return;
  }
  const root = path.resolve(mediaDir());
  const dir = path.resolve(root, workspaceId);
  if (dir.startsWith(root + path.sep)) {
    try {
      fs.rmSync(dir, { recursive: true, force: true });
    } catch {
      /* ignore */
    }
  }
}

export async function getMediaForWorkspace(workspaceId: string, ids: string[]): Promise<MediaRecord[]> {
  if (ids.length === 0) return [];
  const placeholders = ids.map(() => "?").join(",");
  const rows = await all<MediaRecord>(
    `SELECT * FROM media_assets WHERE workspace_id = ? AND deleted_at IS NULL AND id IN (${placeholders})`,
    [workspaceId, ...ids]
  );
  // preserve requested order
  const byId = new Map(rows.map((r) => [r.id, r]));
  return ids.map((id) => byId.get(id)).filter(Boolean) as MediaRecord[];
}

export async function softDeleteMedia(workspaceId: string, mediaId: string): Promise<boolean> {
  const res = await run(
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

export async function getActiveMediaById(assetId: string): Promise<MediaRecord | undefined> {
  return get<MediaRecord>(`SELECT * FROM media_assets WHERE id = ? AND deleted_at IS NULL`, [assetId]);
}
