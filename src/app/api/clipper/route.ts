import { NextRequest } from "next/server";
import { z } from "zod";
import { route, ok, readJson, HttpError, requireApiAuth } from "@/lib/http";
import { getWorkspaceUsage } from "@/lib/entitlements";
import { run } from "@/lib/db";
import { newId } from "@/lib/crypto";
import { rateLimit, tooManyRequests } from "@/lib/rate-limit";

export const GET = route(async () => {
  const auth = await requireApiAuth();
  const usage = await getWorkspaceUsage(auth.workspace.id);
  return ok({
    allowed: usage.plan.videoClipper,
    planKey: usage.planKey,
    used: usage.videoClips.used,
    limit: usage.videoClips.limit,
    maxUploadMb: usage.plan.maxUploadMb,
  });
});

const reserveSchema = z.object({
  clipLabel: z.string().trim().max(120).optional(),
  durationSeconds: z.number().min(0).max(3600).optional(),
  sourceMediaId: z.string().max(80).optional(),
});

/** Reserves one clip export against the monthly plan allowance. */
export const POST = route(async (req: NextRequest) => {
  const auth = await requireApiAuth();
  const limit = rateLimit(`clip:${auth.user.id}`, 120, 60 * 60 * 1000);
  if (!limit.ok) return tooManyRequests(limit.retryAfterSeconds);

  const input = await readJson(req, reserveSchema);
  const usage = await getWorkspaceUsage(auth.workspace.id);
  if (!usage.plan.videoClipper) {
    throw new HttpError("The Video Clipper is available on the Pro plan. Upgrade in Billing to use it.", 402, "plan_limit");
  }
  if (usage.videoClips.used >= usage.videoClips.limit) {
    throw new HttpError(`You have used all ${usage.videoClips.limit} video clips for this month.`, 402, "plan_limit");
  }
  await run(`INSERT INTO usage_events (id, workspace_id, user_id, event_type, quantity, metadata) VALUES (?, ?, ?, 'video_clip', 1, ?)`, [
    newId("use"),
    auth.workspace.id,
    auth.user.id,
    JSON.stringify({ clipLabel: input.clipLabel ?? "", durationSeconds: input.durationSeconds ?? null, sourceMediaId: input.sourceMediaId ?? null }),
  ]);
  return ok({ ok: true, usage: { used: usage.videoClips.used + 1, limit: usage.videoClips.limit } });
});
