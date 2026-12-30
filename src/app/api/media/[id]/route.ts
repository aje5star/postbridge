import { NextRequest } from "next/server";
import { route, ok, HttpError, requireApiAuth } from "@/lib/http";
import { get } from "@/lib/db";
import { softDeleteMedia, deleteMediaFile } from "@/lib/media";
import { logAudit } from "@/lib/audit";

export const DELETE = route(async (req: NextRequest, ctx) => {
  const auth = await requireApiAuth();
  const { id } = await ctx.params;
  const media = await get<{ id: string; storage_path: string; post_id: string | null }>(
    `SELECT id, storage_path, post_id FROM media_assets WHERE id = ? AND workspace_id = ? AND deleted_at IS NULL`,
    [id, auth.workspace.id]
  );
  if (!media) throw new HttpError("Media not found.", 404, "not_found");
  if (media.post_id) {
    const post = await get<{ status: string }>(`SELECT status FROM posts WHERE id = ?`, [media.post_id]);
    if (post && ["scheduled", "publishing"].includes(post.status)) {
      throw new HttpError("This file is used by a scheduled post. Cancel the schedule first.", 409, "media_in_use");
    }
  }
  await softDeleteMedia(auth.workspace.id, id);
  await deleteMediaFile(media.storage_path);
  await logAudit({ workspaceId: auth.workspace.id, userId: auth.user.id, action: "media.deleted", entityType: "media_asset", entityId: id });
  return ok({ ok: true });
});
