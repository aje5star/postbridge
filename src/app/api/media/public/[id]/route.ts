import { NextRequest, NextResponse } from "next/server";
import { getActiveMediaById, readMediaFile, verifyMediaSignature } from "@/lib/media";

/**
 * Short-lived signed media URL used by publishing adapters whose API fetches
 * media from a public URL (Instagram, Threads, Pinterest, Medium, Bluesky links).
 * Access requires a valid HMAC signature + expiry created server-side.
 */
export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const exp = Number(req.nextUrl.searchParams.get("exp"));
  const sig = req.nextUrl.searchParams.get("sig") ?? "";
  if (!verifyMediaSignature(id, exp, sig)) {
    return NextResponse.json({ error: "Invalid or expired media link." }, { status: 403 });
  }
  const media = await getActiveMediaById(id);
  if (!media) return NextResponse.json({ error: "Media not found." }, { status: 404 });
  const buffer = await readMediaFile(media.storage_path);
  if (!buffer) return NextResponse.json({ error: "Media not found." }, { status: 404 });
  return new NextResponse(new Uint8Array(buffer), {
    status: 200,
    headers: {
      "Content-Type": media.mime_type,
      "Content-Length": String(buffer.length),
      "Cache-Control": "private, max-age=600",
    },
  });
}
