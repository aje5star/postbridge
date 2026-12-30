import { NextRequest, NextResponse } from "next/server";
import { processDueJobs } from "@/lib/publishing/engine";

/**
 * Server-side worker trigger for the destination publishing queue.
 * Call with `Authorization: Bearer $CRON_SECRET` (or ?token=$CRON_SECRET) from
 * a scheduler (Vercel Cron, systemd timer, Kubernetes CronJob) or run the
 * long-lived worker with `npm run worker`.
 */
async function handle(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return NextResponse.json({ error: "CRON_SECRET is not configured." }, { status: 503 });
  const header = req.headers.get("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : req.nextUrl.searchParams.get("token") ?? "";
  if (token !== secret) return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  const summary = await processDueJobs({ limit: 25, workerId: "cron-endpoint" });
  return NextResponse.json({ ok: true, ...summary, at: new Date().toISOString() });
}

export async function GET(req: NextRequest) {
  try {
    return await handle(req);
  } catch (e: any) {
    console.error("[cron] processing failed", e);
    return NextResponse.json({ error: "Processing failed." }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  return GET(req);
}
