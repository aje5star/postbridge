import { NextRequest } from "next/server";
import { route, ok, HttpError, requireApiAuth } from "@/lib/http";
import { getStripe, isBillingConfigured } from "@/lib/stripe";
import { get } from "@/lib/db";

/** Open the Stripe Billing Portal so customers can update payment methods or cancel. */
export const POST = route(async (req: NextRequest) => {
  const auth = await requireApiAuth();
  if (!isBillingConfigured()) {
    throw new HttpError("Payments are not configured yet.", 503, "billing_not_configured");
  }
  const sub = await get<{ stripe_customer_id: string | null }>(`SELECT stripe_customer_id FROM subscriptions WHERE workspace_id = ?`, [auth.workspace.id]);
  if (!sub?.stripe_customer_id) throw new HttpError("This workspace has no billing profile yet. Subscribe to Pro first.", 409, "no_customer");
  const origin = req.headers.get("origin") ?? `https://${req.headers.get("host")}`;
  const session = await getStripe()!.billingPortal.sessions.create({ customer: sub.stripe_customer_id, return_url: `${origin}/dashboard/billing` });
  return ok({ ok: true, url: session.url });
});
