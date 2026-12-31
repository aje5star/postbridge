import { requireAuth } from "@/lib/auth";
import { ClipperClient } from "@/components/dashboard/ClipperClient";

export const metadata = { title: "Video Clipper" };

export default async function ClipperPage() {
  const auth = await requireAuth("/dashboard/clipper");
  return <ClipperClient planKey={auth.workspace.plan} />;
}
