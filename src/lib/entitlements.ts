import { all, get, parseJson, run, nowIso } from "./db";
import { DEFAULT_PLANS, type PlanLimits } from "./defaults";
import { settleWorkspacePlan } from "./early-access";

export type PlanKey = "free" | "pro";

/** Reads plan entitlements from platform_settings so admins can change limits without code edits. */
export async function getPlan(key: PlanKey): Promise<PlanLimits> {
  const row = await get<{ value: string }>(`SELECT value FROM platform_settings WHERE key = ?`, [`plan_${key}`]);
  const defaults = DEFAULT_PLANS[key];
  if (!row) return defaults;
  const stored = parseJson<Partial<PlanLimits>>(row.value, {});
  const merged: PlanLimits = {
    ...defaults,
    ...stored,
    key,
    features: Array.isArray(stored.features) ? stored.features! : defaults.features,
  };
  return merged;
}

export async function getAllPlans(): Promise<Record<PlanKey, PlanLimits>> {
  const [free, pro] = await Promise.all([getPlan("free"), getPlan("pro")]);
  return { free, pro };
}

export async function updatePlan(key: PlanKey, limits: PlanLimits, updatedBy?: string) {
  await run(
    `INSERT INTO platform_settings (key, value, description, updated_by, updated_at)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_by = excluded.updated_by, updated_at = excluded.updated_at`,
    [
      `plan_${key}`,
      JSON.stringify(limits),
      `Entitlements for the ${limits.name} plan (JSON). Editable from the admin panel.`,
      updatedBy ?? null,
      nowIso(),
    ]
  );
}

export type WorkspaceUsage = {
  plan: PlanLimits;
  planKey: PlanKey;
  workspaces: { used: number; limit: number };
  socialAccounts: { used: number; limit: number };
  publishes: { used: number; limit: number; periodStart: string; resetAt: string };
  aiGenerations: { used: number; limit: number };
  videoClips: { used: number; limit: number };
};

function monthBounds(now = new Date()) {
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1, 0, 0, 0));
  const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1, 0, 0, 0));
  return { start: start.toISOString(), end: end.toISOString() };
}

export async function getWorkspaceUsage(workspaceId: string): Promise<WorkspaceUsage> {
  const ws = await get<{ plan: PlanKey; owner_id: string }>(`SELECT plan, owner_id FROM workspaces WHERE id = ?`, [workspaceId]);
  // An ended free Pro period moves the workspace back to Free here.
  const planKey: PlanKey = ws?.plan === "pro" ? await settleWorkspacePlan(workspaceId, "pro") : "free";
  const plan = await getPlan(planKey);
  const { start, end } = monthBounds();

  const [ownedRow, accountsRow, publishesRow, aiRow, clipsRow] = await Promise.all([
    ws ? get<{ c: number }>(`SELECT COUNT(*) AS c FROM workspaces WHERE owner_id = ?`, [ws.owner_id]) : Promise.resolve(undefined),
    get<{ c: number }>(
      `SELECT COUNT(*) AS c FROM social_accounts WHERE workspace_id = ? AND status IN ('connected','needs_reauth','error')`,
      [workspaceId]
    ),
    get<{ c: number }>(
      `SELECT COUNT(*) AS c FROM post_destinations
        WHERE workspace_id = ? AND status = 'published' AND published_at >= ? AND published_at < ?`,
      [workspaceId, start, end]
    ),
    get<{ c: number }>(
      `SELECT COALESCE(SUM(quantity), 0) AS c FROM usage_events WHERE workspace_id = ? AND event_type = 'ai_generate' AND created_at >= ?`,
      [workspaceId, start]
    ),
    get<{ c: number }>(
      `SELECT COALESCE(SUM(quantity), 0) AS c FROM usage_events WHERE workspace_id = ? AND event_type = 'video_clip' AND created_at >= ?`,
      [workspaceId, start]
    ),
  ]);
  const ownedWorkspaces = ws ? Number(ownedRow?.c ?? 1) : 1;
  const socialAccounts = Number(accountsRow?.c ?? 0);
  const publishes = Number(publishesRow?.c ?? 0);
  const aiGenerations = Number(aiRow?.c ?? 0);
  const videoClips = Number(clipsRow?.c ?? 0);

  return {
    plan,
    planKey,
    workspaces: { used: ownedWorkspaces, limit: plan.maxWorkspaces },
    socialAccounts: { used: socialAccounts, limit: plan.maxSocialAccounts },
    publishes: { used: publishes, limit: plan.maxPublishesPerMonth, periodStart: start, resetAt: end },
    aiGenerations: { used: aiGenerations, limit: plan.aiGenerationsPerMonth },
    videoClips: { used: videoClips, limit: plan.clipsPerMonth },
  };
}

export async function getDashboardStats(workspaceId: string) {
  const startOfMonth = monthBounds().start;
  const count = async (sql: string, params: unknown[] = []) => Number((await get<{ c: number }>(sql, params))?.c ?? 0);
  const [socialAccounts, needsReauth, publishedThisMonth, publishedTotal, scheduled, drafts, failed, totalPosts] = await Promise.all([
    count(
      `SELECT COUNT(*) AS c FROM social_accounts WHERE workspace_id = ? AND status IN ('connected','needs_reauth','error')`,
      [workspaceId]
    ),
    count(`SELECT COUNT(*) AS c FROM social_accounts WHERE workspace_id = ? AND status = 'needs_reauth'`, [workspaceId]),
    count(
      `SELECT COUNT(*) AS c FROM post_destinations WHERE workspace_id = ? AND status = 'published' AND published_at >= ?`,
      [workspaceId, startOfMonth]
    ),
    count(`SELECT COUNT(*) AS c FROM post_destinations WHERE workspace_id = ? AND status = 'published'`, [workspaceId]),
    count(`SELECT COUNT(*) AS c FROM post_destinations WHERE workspace_id = ? AND status = 'scheduled' AND post_id IN (SELECT id FROM posts WHERE status <> 'draft')`, [workspaceId]),
    count(`SELECT COUNT(*) AS c FROM posts WHERE workspace_id = ? AND status = 'draft'`, [workspaceId]),
    count(`SELECT COUNT(*) AS c FROM post_destinations WHERE workspace_id = ? AND status = 'failed'`, [workspaceId]),
    count(`SELECT COUNT(*) AS c FROM posts WHERE workspace_id = ?`, [workspaceId]),
  ]);
  return { socialAccounts, needsReauth, publishedThisMonth, publishedTotal, scheduled, drafts, failed, totalPosts };
}
