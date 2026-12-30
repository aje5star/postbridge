import { NextRequest } from "next/server";
import { route, readJson, ok, requireApiAuth, requestIp } from "@/lib/http";
import { postInputSchema } from "@/lib/validation";
import { listPosts, savePost } from "@/lib/posts";
import { rateLimit, tooManyRequests } from "@/lib/rate-limit";

export const GET = route(async (req: NextRequest) => {
  const auth = await requireApiAuth();
  const view = req.nextUrl.searchParams.get("view") ?? "all";
  const q = (req.nextUrl.searchParams.get("q") ?? "").trim().slice(0, 80);
  let statuses: string[] | undefined;
  let destinationStatus: string | undefined;
  switch (view) {
    case "drafts":
      statuses = ["draft"];
      break;
    case "scheduled":
      destinationStatus = "scheduled";
      break;
    case "published":
      destinationStatus = "published";
      break;
    case "failed":
      destinationStatus = "failed";
      break;
    default:
      statuses = undefined;
  }
  const posts = await listPosts(auth.workspace.id, { statuses, destinationStatus, search: q || undefined, limit: 150 });
  // A post shows in the view when it matches post-level (drafts) or destination-level (published/scheduled/failed) filters.
  const filtered =
    view === "scheduled"
      ? posts.filter((p) => p.destinations.some((d) => d.status === "scheduled" || d.status === "pending" || d.status === "processing"))
      : view === "published"
        ? posts.filter((p) => p.destinations.some((d) => d.status === "published"))
        : view === "failed"
          ? posts.filter((p) => p.destinations.some((d) => d.status === "failed"))
          : view === "drafts"
            ? posts.filter((p) => p.status === "draft" && p.destinations.every((d) => d.status === "draft" || d.status === "published"))
            : posts;
  return ok({ posts: filtered });
});

export const POST = route(async (req: NextRequest) => {
  const auth = await requireApiAuth();
  const limit = rateLimit(`post-write:${auth.user.id}`, 120, 60 * 1000);
  if (!limit.ok) return tooManyRequests(limit.retryAfterSeconds);
  const input = await readJson(req, postInputSchema);
  const result = await savePost(auth, input);
  const ip = requestIp(req);
  void ip;
  return ok(
    {
      ok: true,
      postId: result.postId,
      destinations: result.destinations.map((d) => ({ id: d.id, platform: d.platform, status: d.status, scheduledFor: d.scheduled_for })),
      message:
        input.status === "draft" ? "Draft saved." : input.status === "schedule" ? "Post scheduled." : "Publishing started. Each destination updates as the platform confirms.",
    },
    201
  );
});
