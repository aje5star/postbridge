import { NextRequest } from "next/server";
import { route, readJson, ok, HttpError, requireApiAuth } from "@/lib/http";
import { postInputSchema } from "@/lib/validation";
import { getPostDetail, savePost, deletePost } from "@/lib/posts";

export const GET = route(async (_req: NextRequest, ctx) => {
  const auth = await requireApiAuth();
  const { id } = await ctx.params;
  const post = await getPostDetail(auth.workspace.id, id);
  if (!post) throw new HttpError("Post not found.", 404, "not_found");
  return ok({ post });
});

export const PATCH = route(async (req: NextRequest, ctx) => {
  const auth = await requireApiAuth();
  const { id } = await ctx.params;
  const input = await readJson(req, postInputSchema);
  const result = await savePost(auth, input, id);
  return ok({
    ok: true,
    postId: result.postId,
    destinations: result.destinations.map((d) => ({ id: d.id, platform: d.platform, status: d.status, scheduledFor: d.scheduled_for })),
    message:
      input.status === "draft" ? "Draft saved." : input.status === "schedule" ? "Schedule updated." : "Publishing started. Each destination updates as the platform confirms.",
  });
});

export const DELETE = route(async (_req: NextRequest, ctx) => {
  const auth = await requireApiAuth();
  const { id } = await ctx.params;
  await deletePost(auth, id);
  return ok({ ok: true, message: "Post deleted." });
});
