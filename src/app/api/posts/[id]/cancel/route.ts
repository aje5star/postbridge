import { NextRequest } from "next/server";
import { route, ok, requireApiAuth } from "@/lib/http";
import { cancelPostSchedule } from "@/lib/posts";

export const POST = route(async (_req: NextRequest, ctx) => {
  const auth = await requireApiAuth();
  const { id } = await ctx.params;
  await cancelPostSchedule(auth, id);
  return ok({ ok: true, message: "Schedule cancelled. The post is back in Drafts." });
});
