import Stripe from "stripe";
import { run, get, nowIso } from "./db";
import { logAudit } from "./audit";

let cached: Stripe | null = null;

export function isBillingConfigured(): boolean {
  return Boolean(process.env.STRIPE_SECRET_KEY && process.env.STRIPE_PRICE_PRO_MONTHLY);
}

export function getStripe(): Stripe | null {
  if (cached) return cached;
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) return null;
  cached = new Stripe(key);
  return cached;
}

export function getPriceId(interval: "month" | "year"): string | null {
  if (interval === "year") return process.env.STRIPE_PRICE_PRO_YEARLY || null;
  return process.env.STRIPE_PRICE_PRO_MONTHLY || null;
}

export function isProPrice(priceId: string | null | undefined): boolean {
  if (!priceId) return false;
  return [process.env.STRIPE_PRICE_PRO_MONTHLY, process.env.STRIPE_PRICE_PRO_YEARLY].filter(Boolean).includes(priceId);
}

/** Applies a Stripe subscription's state to the workspace (plan + subscription row). */
export async function applyStripeSubscription(subscription: Stripe.Subscription, workspaceId: string) {
  const item = subscription.items.data[0];
  const priceId = item?.price?.id ?? null;
  const activeStatuses = ["active", "trialing"];
  const plan = activeStatuses.includes(subscription.status) && isProPrice(priceId) ? "pro" : "free";
  const interval = (item?.price?.recurring?.interval as string | undefined) === "year" ? "year" : "month";
  const periodStart = (subscription as any).current_period_start ? new Date((subscription as any).current_period_start * 1000).toISOString() : null;
  const periodEnd = (subscription as any).current_period_end ? new Date((subscription as any).current_period_end * 1000).toISOString() : null;
  const customerId = typeof subscription.customer === "string" ? subscription.customer : subscription.customer?.id ?? null;

  await run(
    `INSERT INTO subscriptions (id, workspace_id, plan, status, stripe_customer_id, stripe_subscription_id, stripe_price_id, billing_interval, current_period_start, current_period_end, cancel_at_period_end, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(workspace_id) DO UPDATE SET plan = excluded.plan, status = excluded.status, stripe_customer_id = excluded.stripe_customer_id,
       stripe_subscription_id = excluded.stripe_subscription_id, stripe_price_id = excluded.stripe_price_id, billing_interval = excluded.billing_interval,
       current_period_start = excluded.current_period_start, current_period_end = excluded.current_period_end, cancel_at_period_end = excluded.cancel_at_period_end, updated_at = excluded.updated_at`,
    [
      `sub_${workspaceId}`,
      workspaceId,
      plan,
      subscription.status,
      customerId,
      subscription.id,
      priceId,
      interval,
      periodStart,
      periodEnd,
      subscription.cancel_at_period_end ? 1 : 0,
      nowIso(),
    ]
  );
  await run(`UPDATE workspaces SET plan = ?, updated_at = ? WHERE id = ?`, [plan, nowIso(), workspaceId]);
  const owner = await get<{ owner_id: string }>(`SELECT owner_id FROM workspaces WHERE id = ?`, [workspaceId]);
  await logAudit({ workspaceId, userId: owner?.owner_id ?? null, action: "billing.subscription_synced", entityType: "subscription", entityId: subscription.id, metadata: { plan, status: subscription.status } });
}

export async function downgradeWorkspace(workspaceId: string, stripeSubscriptionId: string | null, status = "canceled") {
  await run(`UPDATE subscriptions SET plan = 'free', status = ?, cancel_at_period_end = 0, updated_at = ? WHERE workspace_id = ?`, [status, nowIso(), workspaceId]);
  await run(`UPDATE workspaces SET plan = 'free', updated_at = ? WHERE id = ?`, [nowIso(), workspaceId]);
  const owner = await get<{ owner_id: string }>(`SELECT owner_id FROM workspaces WHERE id = ?`, [workspaceId]);
  await logAudit({ workspaceId, userId: owner?.owner_id ?? null, action: "billing.subscription_ended", entityType: "subscription", entityId: stripeSubscriptionId ?? undefined });
}
