import { NextRequest } from "next/server";
import { route, ok, HttpError, requireApiAuth, requestIp } from "@/lib/http";
import { all, run } from "@/lib/db";
import { storeUploadedMedia, type MediaRecord } from "@/lib/media";
import { newId } from "@/lib/crypto";
import { getWorkspaceUsage } from "@/lib/entitlements";
import { rateLimit, tooManyRequests } from "@/lib/rate-limit";
import { logAudit } from "@/lib/audit";

export const GET = route(async () => {
  const auth = await requireApiAuth();
  const items = await all<MediaRecord & { post_title?: string | null }>(
    `SELECT m.id, m.workspace_id, m.post_id, m.uploaded_by, m.file_name, m.mime_type, m.kind, m.size_bytes, m.storage_path, m.created_at, m.deleted_at,
            p.title AS post_title
       FROM media_assets m LEFT JOIN posts p ON p.id = m.post_id
      WHERE m.workspace_id = ? AND m.deleted_at IS NULL ORDER BY m.created_at DESC LIMIT 200`,
    [auth.workspace.id]
  );
  const usage = await getWorkspaceUsage(auth.workspace.id);
  return ok({
    media: items.map((m) => ({
      id: m.id,
      fileName: m.file_name,
      mimeType: m.mime_type,
      kind: m.kind,
      sizeBytes: m.size_bytes,
      postId: m.post_id,
      postTitle: (m as any).post_title ?? null,
      createdAt: m.created_at,
      url: `/api/media/${m.id}/file`,
    })),
    limits: { maxUploadMb: usage.plan.maxUploadMb, maxMediaPerPost: usage.plan.maxMediaPerPost },
  });
});

export const POST = route(async (req: NextRequest) => {
  const auth = await requireApiAuth();
  const limit = rateLimit(`upload:${auth.user.id}`, 60, 60 * 60 * 1000);
  if (!limit.ok) return tooManyRequests(limit.retryAfterSeconds);

  const contentType = req.headers.get("content-type") ?? "";
  if (!contentType.includes("multipart/form-data")) throw new HttpError("Send the file as multipart/form-data.", 400, "bad_request");
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    throw new HttpError("Upload could not be read. The file may be too large.", 400, "bad_upload");
  }
  const file = form.get("file");
  if (!(file instanceof File)) throw new HttpError("Choose a file to upload.", 400, "no_file");

  const stored = await storeUploadedMedia({ workspaceId: auth.workspace.id, userId: auth.user.id, file, planKey: auth.workspace.plan });
  await run(`INSERT INTO usage_events (id, workspace_id, user_id, event_type, quantity, metadata) VALUES (?, ?, ?, 'media_upload', 1, ?)`, [
    newId("use"),
    auth.workspace.id,
    auth.user.id,
    JSON.stringify({ mediaId: stored.id, bytes: stored.sizeBytes, mime: stored.mimeType }),
  ]);
  await logAudit({ workspaceId: auth.workspace.id, userId: auth.user.id, action: "media.uploaded", entityType: "media_asset", entityId: stored.id, metadata: { mime: stored.mimeType, bytes: stored.sizeBytes }, ip: requestIp(req) });

  return ok(
    {
      ok: true,
      media: {
        id: stored.id,
        fileName: stored.fileName,
        mimeType: stored.mimeType,
        kind: stored.kind,
        sizeBytes: stored.sizeBytes,
        url: `/api/media/${stored.id}/file`,
      },
    },
    201
  );
});
