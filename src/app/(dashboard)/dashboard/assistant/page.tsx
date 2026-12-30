import { requireAuth } from "@/lib/auth";
import { AssistantClient } from "@/components/dashboard/AssistantClient";

export const metadata = { title: "AI Assistant" };

export default async function AssistantPage() {
  const auth = await requireAuth("/dashboard/assistant");
  return <AssistantClient planKey={auth.workspace.plan} />;
}
