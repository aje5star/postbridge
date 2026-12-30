import { NextRequest } from "next/server";
import { route, ok, requireApiAuth } from "@/lib/http";
import { getAllPlans, getWorkspaceUsage } from "@/lib/entitlements";
import { earlyAccessStatus } from "@/lib/early-access";
import { get } from "@/lib/db";

export const GET = route(async (_req: NextRequest) => {
  const auth = await requireApiAuth();
  const usage = await getWorkspaceUsage(auth.workspace.id);
  const subscription = await get<any>(
    `SELECT plan, status, stripe_customer_id, stripe_subscription_id, billing_interval, current_period_start, current_period_end, cancel_at_period_end
       FROM subscriptions WHERE workspace_id = ?`,
    [auth.workspace.id]
  );
  return ok({
    plans: await getAllPlans(),
    planKey: usage.planKey,
    earlyAccess: await earlyAccessStatus(),
    workspace: { id: auth.workspace.id, name: auth.workspace.name, plan: auth.workspace.plan },
    usage,
    subscription: subscription
      ? {
          plan: subscription.plan,
          status: subscription.status,
          interval: subscription.billing_interval,
          currentPeriodEnd: subscription.current_period_end,
          cancelAtPeriodEnd: Boolean(subscription.cancel_at_period_end),
          hasCustomer: Boolean(subscription.stripe_customer_id),
          hasStripeSubscription: Boolean(subscription.stripe_subscription_id),
        }
      : null,
    billing: {
      configured: Boolean(process.env.STRIPE_SECRET_KEY && process.env.STRIPE_PRICE_PRO_MONTHLY),
      monthlyPriceSet: Boolean(process.env.STRIPE_PRICE_PRO_MONTHLY),
      yearlyPriceSet: Boolean(process.env.STRIPE_PRICE_PRO_YEARLY),
      webhookSet: Boolean(process.env.STRIPE_WEBHOOK_SECRET),
      paymentsLive: process.env.STRIPE_LIVE_MODE === "true",
    },
  });
});
