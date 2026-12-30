import { NextRequest } from "next/server";
import type Stripe from "stripe";
import { z } from "zod";
import { route, readJson, ok, HttpError, requireApiAuth } from "@/lib/http";
import { getStripe, getPriceId, isBillingConfigured } from "@/lib/stripe";
import { get, run, nowIso } from "@/lib/db";
import { newId } from "@/lib/crypto";
import { logAudit } from "@/lib/audit";

const schema = z.object({ interval: z.enum(["month", "year"]).default("month") });

/** Create a Stripe Checkout session for the Pro plan. Never runs without Stripe credentials. */
export const POST = route(async (req: NextRequest) => {
  const auth = await requireApiAuth();
  if (auth.workspace.plan === "pro") throw new HttpError("This workspace is already on the Pro plan.", 409, "already_pro");
  if (!isBillingConfigured()) {
    throw new HttpError("Payments are not configured yet. Add STRIPE_SECRET_KEY and the Pro price IDs on the server to enable checkout.", 503, "billing_not_configured");
  }
  const input = await readJson(req, schema);
  const interval: "month" | "year" = input.interval === "year" ? "year" : "month";
  const priceId = getPriceId(interval);
  if (!priceId) {
    throw new HttpError(`The Stripe price for the ${interval}ly Pro plan is not configured.`, 503, "billing_not_configured");
  }
  const stripe = getStripe()!;
  const origin = req.headers.get("origin") ?? `https://${req.headers.get("host")}`;

  let sub = await get<{ stripe_customer_id: string | null }>(`SELECT stripe_customer_id FROM subscriptions WHERE workspace_id = ?`, [auth.workspace.id]);
  if (!sub) {
    await run(`INSERT INTO subscriptions (id, workspace_id, plan, status) VALUES (?, ?, 'free', 'active')`, [newId("sub"), auth.workspace.id]);
    sub = { stripe_customer_id: null };
  }
  let customerId = sub.stripe_customer_id;
  if (!customerId) {
    const customer = await stripe.customers.create({
      email: auth.user.email,
      name: auth.profile.full_name || auth.user.email,
      metadata: { workspaceId: auth.workspace.id, userId: auth.user.id },
    });
    customerId = customer.id;
    await run(`UPDATE subscriptions SET stripe_customer_id = ?, updated_at = ? WHERE workspace_id = ?`, [customerId, nowIso(), auth.workspace.id]);
  }

  const sessionParams: Stripe.Checkout.SessionCreateParams = {
    mode: "subscription",
    customer: customerId,
    line_items: [{ price: priceId, quantity: 1 }],
    success_url: `${origin}/dashboard/billing?checkout=success`,
    cancel_url: `${origin}/dashboard/billing?checkout=cancelled`,
    client_reference_id: auth.workspace.id,
    subscription_data: { metadata: { workspaceId: auth.workspace.id, plan: "pro", interval } },
    metadata: { workspaceId: auth.workspace.id, plan: "pro", interval },
    allow_promotion_codes: true,
  };
  const session = await stripe.checkout.sessions.create(sessionParams);
  await logAudit({ workspaceId: auth.workspace.id, userId: auth.user.id, action: "billing.checkout_created", entityType: "subscription", metadata: { interval } });
  return ok({ ok: true, url: session.url });
});
