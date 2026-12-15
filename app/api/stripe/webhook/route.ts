import { NextResponse, type NextRequest } from "next/server";
import type Stripe from "stripe";
import { paymentReceivedEmail, sendEmail } from "@/lib/email";
import { appUrl, serverEnv } from "@/lib/env";
import { formatMoney } from "@/lib/money";
import { getStripe } from "@/lib/stripe";
import { createAdminClient } from "@/lib/supabase/admin";
import { uuidSchema } from "@/lib/validation";

// Stripe webhook. The signature is verified against the raw body before
// anything is trusted; processing is idempotent per event and per session.
export async function POST(request: NextRequest) {
  const secret = serverEnv().STRIPE_WEBHOOK_SECRET;
  const signature = request.headers.get("stripe-signature");
  if (!secret) {
    console.error("stripe webhook: STRIPE_WEBHOOK_SECRET is not set");
    return new NextResponse("Webhook not configured", { status: 500 });
  }
  if (!signature) return new NextResponse("Missing signature", { status: 400 });

  const body = await request.text();
  let event: Stripe.Event;
  try {
    event = getStripe().webhooks.constructEvent(body, signature, secret);
  } catch {
    return new NextResponse("Invalid signature", { status: 400 });
  }

  if (event.type === "checkout.session.completed" || event.type === "checkout.session.async_payment_succeeded") {
    const session = event.data.object;
    // Card payments are "paid" on completion; delayed methods are confirmed
    // by the async_payment_succeeded event instead.
    if (session.payment_status === "paid") {
      const outcome = await recordPayment(event, session);
      if (outcome === "error") return new NextResponse("Processing failed", { status: 500 });
    }
  }

  return NextResponse.json({ received: true });
}

async function recordPayment(event: Stripe.Event, session: Stripe.Checkout.Session): Promise<"ok" | "ignored" | "error"> {
  const invoiceId = session.metadata?.invoice_id;
  if (!invoiceId || !uuidSchema.safeParse(invoiceId).success || !session.amount_total || !session.currency) {
    console.warn("stripe webhook: session without usable invoice metadata", { eventId: event.id });
    return "ignored";
  }

  const admin = createAdminClient();
  const { data: outcome, error } = await admin.rpc("apply_stripe_payment", {
    p_event_id: event.id,
    p_event_type: event.type,
    p_checkout_session_id: session.id,
    p_payment_intent_id: typeof session.payment_intent === "string" ? session.payment_intent : (session.payment_intent?.id ?? null),
    p_invoice_id: invoiceId,
    p_amount_cents: session.amount_total,
    p_currency: session.currency,
  });

  if (error) {
    // Non-2xx makes Stripe retry later.
    console.error("stripe webhook: failed to apply payment", { eventId: event.id, message: error.message });
    return "error";
  }
  if (outcome !== "applied") {
    console.info("stripe webhook: payment not applied", { eventId: event.id, outcome });
    return "ignored";
  }

  await notifyOwners(invoiceId, session.amount_total, session.currency.toUpperCase());
  return "ok";
}

async function notifyOwners(invoiceId: string, amountCents: number, currency: string) {
  try {
    const admin = createAdminClient();
    const { data: invoice } = await admin.from("invoices").select("id, number, workspace_id, clients(name)").eq("id", invoiceId).single();
    if (!invoice) return;
    const { data: owners } = await admin
      .from("workspace_members")
      .select("profiles(email)")
      .eq("workspace_id", invoice.workspace_id)
      .eq("role", "owner");
    const recipients = (owners ?? []).flatMap((o) => (o.profiles?.email ? [o.profiles.email] : []));
    if (recipients.length === 0) return;

    const template = paymentReceivedEmail({
      invoiceNumber: invoice.number,
      clientName: invoice.clients?.name ?? "A client",
      amount: formatMoney(amountCents, currency),
      url: appUrl(`/w/${invoice.workspace_id}/invoices/${invoice.id}`),
    });
    await sendEmail({ ...template, to: recipients });
  } catch (error) {
    // The payment is recorded; a failed notification must not trigger a retry.
    console.error("stripe webhook: owner notification failed", error);
  }
}
