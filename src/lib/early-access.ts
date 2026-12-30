import { get, run, nowIso } from "./db";

/**
 * Early access offer: the first 100 accounts get the Pro plan free for 2 months.
 * After that time the workspace moves back to the Free plan. No payment is taken.
 *
 * The grant is stored in the existing subscriptions table (plan 'pro', status 'trialing',
 * no Stripe ids, current_period_end = end of the free period), so no schema change is needed.
 * An ended grant keeps current_period_end and gets plan 'free', status 'canceled'; that is how
 * an ended grant still counts against the 100 spots.
 */
export function earlyAccessConfig(): { limit: number; months: number } {
  const rawLimit = process.env.EARLY_ACCESS_LIMIT;
  const rawMonths = process.env.EARLY_ACCESS_MONTHS;
  const limit = rawLimit === undefined || rawLimit === "" ? 100 : Math.max(0, Math.floor(Number(rawLimit) || 0));
  const months = rawMonths === undefined || rawMonths === "" ? 2 : Math.max(1, Math.floor(Number(rawMonths) || 2));
  return { limit, months };
}

const GRANTED_WHERE = `stripe_subscription_id IS NULL AND (
  (plan = 'pro' AND status = 'trialing')
  OR (plan = 'free' AND status = 'canceled' AND current_period_end IS NOT NULL)
)`;

function addMonths(date: Date, months: number): Date {
  const result = new Date(date.getTime());
  const day = result.getUTCDate();
  result.setUTCDate(1);
  result.setUTCMonth(result.getUTCMonth() + months);
  const lastDay = new Date(Date.UTC(result.getUTCFullYear(), result.getUTCMonth() + 1, 0)).getUTCDate();
  result.setUTCDate(Math.min(day, lastDay));
  return result;
}

export async function earlyAccessStatus(): Promise<{ limit: number; months: number; used: number; remaining: number }> {
  const { limit, months } = earlyAccessConfig();
  const row = await get<{ c: number }>(`SELECT COUNT(*) AS c FROM subscriptions WHERE ${GRANTED_WHERE}`);
  const used = Number(row?.c ?? 0);
  return { limit, months, used, remaining: Math.max(0, limit - used) };
}

/** Gives a workspace the free Pro period when a spot is still open. The spot check and the grant are one SQL statement. */
export async function grantEarlyAccessIfAvailable(workspaceId: string): Promise<{ granted: boolean; endsAt: string | null }> {
  const { limit, months } = earlyAccessConfig();
  if (limit <= 0) return { granted: false, endsAt: null };
  const now = new Date();
  const start = now.toISOString();
  const endsAt = addMonths(now, months).toISOString();
  const res = await run(
    `UPDATE subscriptions
        SET plan = 'pro', status = 'trialing', billing_interval = NULL, current_period_start = ?, current_period_end = ?,
            cancel_at_period_end = 1, updated_at = ?
      WHERE workspace_id = ?
        AND (SELECT COUNT(*) FROM subscriptions WHERE ${GRANTED_WHERE}) < ?`,
    [start, endsAt, start, workspaceId, limit]
  );
  if (res.changes === 0) return { granted: false, endsAt: null };
  await run(`UPDATE workspaces SET plan = 'pro', updated_at = ? WHERE id = ?`, [start, workspaceId]);
  return { granted: true, endsAt };
}

/**
 * Returns the plan the workspace has right now. When the free Pro period has ended,
 * the workspace and its subscription are moved back to Free before the plan is returned.
 */
export async function settleWorkspacePlan(workspaceId: string, knownPlan?: "free" | "pro"): Promise<"free" | "pro"> {
  let plan: "free" | "pro" = knownPlan ?? "free";
  if (knownPlan === undefined) {
    const ws = await get<{ plan: "free" | "pro" }>(`SELECT plan FROM workspaces WHERE id = ?`, [workspaceId]);
    plan = ws?.plan === "pro" ? "pro" : "free";
  }
  if (plan !== "pro") return "free";
  const sub = await get<{ status: string; plan: string; current_period_end: string | null; stripe_subscription_id: string | null }>(
    `SELECT status, plan, current_period_end, stripe_subscription_id FROM subscriptions WHERE workspace_id = ?`,
    [workspaceId]
  );
  const isEarlyAccess = Boolean(sub && sub.plan === "pro" && sub.status === "trialing" && !sub.stripe_subscription_id);
  if (isEarlyAccess && sub?.current_period_end && sub.current_period_end <= nowIso()) {
    const now = nowIso();
    await run(`UPDATE workspaces SET plan = 'free', updated_at = ? WHERE id = ? AND plan = 'pro'`, [now, workspaceId]);
    await run(
      `UPDATE subscriptions SET plan = 'free', status = 'canceled', cancel_at_period_end = 0, updated_at = ?
        WHERE workspace_id = ? AND plan = 'pro' AND status = 'trialing' AND stripe_subscription_id IS NULL`,
      [now, workspaceId]
    );
    return "free";
  }
  return "pro";
}
