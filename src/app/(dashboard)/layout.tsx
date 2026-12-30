import { requireAuth } from "@/lib/auth";
import { getWorkspaceUsage } from "@/lib/entitlements";
import { get } from "@/lib/db";
import { AppShell } from "@/components/dashboard/AppShell";

export const dynamic = "force-dynamic";

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const auth = await requireAuth("/dashboard");
  const usage = await getWorkspaceUsage(auth.workspace.id);
  const announcement = await get<{ title: string; body: string; level: string }>(
    `SELECT title, body, level FROM announcements WHERE is_published = 1 ORDER BY created_at DESC LIMIT 1`
  );

  return (
    <AppShell
      user={{ email: auth.user.email, fullName: auth.profile.full_name, role: auth.profile.role, theme: auth.profile.theme }}
      workspace={{ id: auth.workspace.id, name: auth.workspace.name, plan: auth.workspace.plan }}
      workspaces={auth.workspaces.map((w) => ({ id: w.id, name: w.name, plan: w.plan }))}
      usage={{
        planName: usage.plan.name,
        planKey: usage.planKey,
        publishesUsed: usage.publishes.used,
        publishesLimit: usage.publishes.limit,
        accountsUsed: usage.socialAccounts.used,
        accountsLimit: usage.socialAccounts.limit,
        workspacesUsed: usage.workspaces.used,
        workspacesLimit: usage.workspaces.limit,
        resetAt: usage.publishes.resetAt,
      }}
      announcement={announcement ?? null}
    >
      {children}
    </AppShell>
  );
}
