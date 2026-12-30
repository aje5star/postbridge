import { requireAuth } from "@/lib/auth";
import { getWorkspaceUsage } from "@/lib/entitlements";
import { SettingsClient } from "@/components/dashboard/SettingsClient";

export const metadata = { title: "Settings" };

export default async function SettingsPage() {
  const auth = await requireAuth("/dashboard/settings");
  const usage = await getWorkspaceUsage(auth.workspace.id);
  return (
    <SettingsClient
      user={{ email: auth.user.email, createdAt: auth.user.created_at }}
      profile={{ fullName: auth.profile.full_name, company: auth.profile.company ?? "", timezone: auth.profile.timezone, theme: auth.profile.theme, role: auth.profile.role }}
      currentWorkspace={{ id: auth.workspace.id, name: auth.workspace.name, slug: auth.workspace.slug, plan: auth.workspace.plan, owner_id: auth.workspace.owner_id }}
      workspaces={auth.workspaces.map((w) => ({ id: w.id, name: w.name, slug: w.slug, plan: w.plan, owner_id: w.owner_id }))}
      planKey={usage.planKey}
      limits={{ maxWorkspaces: usage.plan.maxWorkspaces, maxUploadMb: usage.plan.maxUploadMb }}
    />
  );
}
