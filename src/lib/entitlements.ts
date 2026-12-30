import { all, get, parseJson, run, nowIso } from "./db";
import { DEFAULT_PLANS, type PlanLimits } from "./defaults";

export type PlanKey = "free" | "pro";

/** Reads plan entitlements from platform_settings so admins can change limits without code edits. */
export function getPlan(key: PlanKey): PlanLimits {
  const row = get<{ value: string }>(`SELECT value FROM platform_settings WHERE key = ?`, [`plan_${key}`]);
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

export function getAllPlans(): Record<PlanKey, PlanLimits> {
  return { free: getPlan("free"), pro: getPlan("pro") };
}

export function updatePlan(key: PlanKey, limits: PlanLimits, updatedBy?: string) {
  run(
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
};

function monthBounds(now = new Date()) {
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1, 0, 0, 0));
  const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1, 0, 0, 0));
  return { start: start.toISOString(), end: end.toISOString() };
}

export function getWorkspaceUsage(workspaceId: string): WorkspaceUsage {
  const ws = get<{ plan: PlanKey; owner_id: string }>(`SELECT plan, owner_id FROM workspaces WHERE id = ?`, [workspaceId]);
  const planKey: PlanKey = ws?.plan === "pro" ? "pro" : "free";
  const plan = getPlan(planKey);
  const { start, end } = monthBounds();

  const ownedWorkspaces = ws ? Number(get<{ c: number }>(`SELECT COUNT(*) AS c FROM workspaces WHERE owner_id = ?`, [ws.owner_id])?.c ?? 1) : 1;
  const socialAccounts = Number(
    get<{ c: number }>(
      `SELECT COUNT(*) AS c FROM social_accounts WHERE workspace_id = ? AND status IN ('connected','needs_reauth','error')`,
      [workspaceId]
    )?.c ?? 0
  );
  const publishes = Number(
    get<{ c: number }>(
      `SELECT COUNT(*) AS c FROM post_destinations
        WHERE workspace_id = ? AND status = 'published' AND published_at >= ? AND published_at < ?`,
      [workspaceId, start, end]
    )?.c ?? 0
  );
  const aiGenerations = Number(
    get<{ c: number }>(
      `SELECT COALESCE(SUM(quantity), 0) AS c FROM usage_events WHERE workspace_id = ? AND event_type = 'ai_generate' AND created_at >= ?`,
      [workspaceId, start]
    )?.c ?? 0
  );

  return {
    plan,
    planKey,
    workspaces: { used: ownedWorkspaces, limit: plan.maxWorkspaces },
    socialAccounts: { used: socialAccounts, limit: plan.maxSocialAccounts },
    publishes: { used: publishes, limit: plan.maxPublishesPerMonth, periodStart: start, resetAt: end },
    aiGenerations: { used: aiGenerations, limit: plan.aiGenerationsPerMonth },
  };
}

export function getDashboardStats(workspaceId: string) {
  const startOfMonth = monthBounds().start;
  const count = (sql: string, params: unknown[] = []) => Number(get<{ c: number }>(sql, params)?.c ?? 0);
  return {
    socialAccounts: count(
      `SELECT COUNT(*) AS c FROM social_accounts WHERE workspace_id = ? AND status IN ('connected','needs_reauth','error')`,
      [workspaceId]
    ),
    needsReauth: count(`SELECT COUNT(*) AS c FROM social_accounts WHERE workspace_id = ? AND status = 'needs_reauth'`, [workspaceId]),
    publishedThisMonth: count(
      `SELECT COUNT(*) AS c FROM post_destinations WHERE workspace_id = ? AND status = 'published' AND published_at >= ?`,
      [workspaceId, startOfMonth]
    ),
    publishedTotal: count(`SELECT COUNT(*) AS c FROM post_destinations WHERE workspace_id = ? AND status = 'published'`, [workspaceId]),
    scheduled: count(`SELECT COUNT(*) AS c FROM post_destinations WHERE workspace_id = ? AND status = 'scheduled' AND post_id IN (SELECT id FROM posts WHERE status <> 'draft')`, [workspaceId]),
    drafts: count(`SELECT COUNT(*) AS c FROM posts WHERE workspace_id = ? AND status = 'draft'`, [workspaceId]),
    failed: count(`SELECT COUNT(*) AS c FROM post_destinations WHERE workspace_id = ? AND status = 'failed'`, [workspaceId]),
    totalPosts: count(`SELECT COUNT(*) AS c FROM posts WHERE workspace_id = ?`, [workspaceId]),
  };
}
