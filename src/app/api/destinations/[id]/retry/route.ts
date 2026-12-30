import { NextRequest } from "next/server";
import { route, ok, requireApiAuth } from "@/lib/http";
import { retryDestination } from "@/lib/posts";

export const POST = route(async (_req: NextRequest, ctx) => {
  const auth = await requireApiAuth();
  const { id } = await ctx.params;
  await retryDestination(auth, id);
  return ok({ ok: true, message: "Retry queued. The destination will update when the platform responds." });
});
