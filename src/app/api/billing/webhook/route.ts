import { NextRequest, NextResponse } from "next/server";
import type Stripe from "stripe";
import { getStripe, applyStripeSubscription, downgradeWorkspace } from "@/lib/stripe";
import { get, run, nowIso } from "@/lib/db";
import { newId } from "@/lib/crypto";
import { logAudit } from "@/lib/audit";

/**
 * Stripe webhook. Signature verification uses the raw request body and
 * STRIPE_WEBHOOK_SECRET. Unverified requests are rejected.
 */
export async function POST(req: NextRequest) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  const stripe = getStripe();
  if (!stripe || !secret) {
    return NextResponse.json({ error: "Billing is not configured." }, { status: 503 });
  }
  const signature = req.headers.get("stripe-signature");
  if (!signature) return NextResponse.json({ error: "Missing Stripe signature." }, { status: 400 });
  const payload = await req.text();
  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(payload, signature, secret);
  } catch (e: any) {
    console.warn("[stripe] webhook signature verification failed:", e?.message);
    return NextResponse.json({ error: "Invalid signature." }, { status: 400 });
  }

  try {
    switch (event.type) {
      case "checkout.session.completed": {
        const session = event.data.object as Stripe.Checkout.Session;
        const workspaceId = session.metadata?.workspaceId ?? session.client_reference_id;
        if (workspaceId && session.subscription) {
          const subscription = await stripe.subscriptions.retrieve(String(session.subscription));
          await applyStripeSubscription(subscription, workspaceId);
        }
        break;
      }
      case "customer.subscription.created":
      case "customer.subscription.updated": {
        const subscription = event.data.object as Stripe.Subscription;
        const workspaceId = await resolveWorkspaceId(stripe, subscription);
        if (workspaceId) await applyStripeSubscription(subscription, workspaceId);
        break;
      }
      case "customer.subscription.deleted": {
        const subscription = event.data.object as Stripe.Subscription;
        const workspaceId = await resolveWorkspaceId(stripe, subscription);
        if (workspaceId) await downgradeWorkspace(workspaceId, subscription.id, "canceled");
        break;
      }
      case "invoice.payment_failed": {
        const invoice = event.data.object as Stripe.Invoice;
        const customerId = typeof invoice.customer === "string" ? invoice.customer : invoice.customer?.id;
        if (customerId) {
          await run(`UPDATE subscriptions SET status = 'past_due', updated_at = ? WHERE stripe_customer_id = ?`, [nowIso(), customerId]);
        }
        break;
      }
      default:
        break;
    }
  } catch (e) {
    console.error("[stripe] webhook handling failed:", e);
    return NextResponse.json({ error: "Webhook handler failed." }, { status: 500 });
  }
  return NextResponse.json({ received: true });
}

async function resolveWorkspaceId(stripe: Stripe, subscription: Stripe.Subscription): Promise<string | null> {
  if (subscription.metadata?.workspaceId) return subscription.metadata.workspaceId;
  const existing = await get<{ workspace_id: string }>(`SELECT workspace_id FROM subscriptions WHERE stripe_subscription_id = ?`, [subscription.id]);
  if (existing) return existing.workspace_id;
  const customerId = typeof subscription.customer === "string" ? subscription.customer : subscription.customer?.id;
  if (customerId) {
    const byCustomer = await get<{ workspace_id: string }>(`SELECT workspace_id FROM subscriptions WHERE stripe_customer_id = ?`, [customerId]);
    if (byCustomer) return byCustomer.workspace_id;
  }
  return null;
}

export async function GET() {
  return NextResponse.json({ error: "Method not allowed." }, { status: 405 });
}

void newId;
void logAudit;
