import { NextRequest, NextResponse } from "next/server";
import { requireApiAuth, route, HttpError } from "@/lib/http";
import { get } from "@/lib/db";
import { readMediaFile } from "@/lib/media";

/** Authenticated media streaming. Tenant-scoped: only members of the owning workspace can read. */
export const GET = route(async (_req: NextRequest, ctx) => {
  const auth = await requireApiAuth();
  const { id } = await ctx.params;
  const media = await get<{ storage_path: string; mime_type: string; file_name: string; workspace_id: string }>(
    `SELECT storage_path, mime_type, file_name, workspace_id FROM media_assets WHERE id = ? AND workspace_id = ? AND deleted_at IS NULL`,
    [id, auth.workspace.id]
  );
  if (!media) throw new HttpError("Media not found.", 404, "not_found");
  const buffer = await readMediaFile(media.storage_path);
  if (!buffer) throw new HttpError("Media file is missing from storage.", 404, "not_found");
  return new NextResponse(new Uint8Array(buffer), {
    status: 200,
    headers: {
      "Content-Type": media.mime_type,
      "Content-Length": String(buffer.length),
      "Cache-Control": "private, max-age=300",
      "Content-Disposition": `inline; filename="${media.file_name.replace(/["\r\n]/g, "_")}"`,
    },
  });
});
