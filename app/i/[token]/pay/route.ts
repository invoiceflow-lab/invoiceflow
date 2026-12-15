import { NextResponse, type NextRequest } from "next/server";
import { appUrl } from "@/lib/env";
import { amountDueCents, isPayable } from "@/lib/invoices";
import { findSharedInvoice } from "@/lib/public-access";
import { getStripe, isStripeConfigured } from "@/lib/stripe";

// Creates a Stripe Checkout Session for the amount currently due and sends
// the payer to Stripe. Amount and currency always come from the database,
// never from the request.
export async function POST(request: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;

  const origin = request.headers.get("origin");
  if (origin && origin !== request.nextUrl.origin) return new NextResponse("Forbidden", { status: 403 });
  if (!isStripeConfigured()) return new NextResponse("Online payments are not available", { status: 503 });

  const result = await findSharedInvoice(token, "checkout");
  if (result.status === "rate_limited") return new NextResponse("Too many requests", { status: 429, headers: { "Retry-After": "600" } });
  if (result.status === "not_found") return new NextResponse("Not found", { status: 404 });

  const { invoice, client, workspace } = result.value;
  if (!isPayable(invoice)) return NextResponse.redirect(new URL(`/i/${token}`, request.nextUrl.origin), { status: 303 });

  const amount = amountDueCents(invoice);
  // Re-clicking "Pay" within the same minute reuses the same session; every
  // parameter is derived from that minute so the idempotent request matches.
  const minute = Math.floor(Date.now() / 60_000);
  const session = await getStripe().checkout.sessions.create(
    {
      mode: "payment",
      client_reference_id: invoice.id,
      customer_email: client.email ?? undefined,
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: invoice.currency.toLowerCase(),
            unit_amount: amount,
            product_data: { name: `Invoice ${invoice.number}`, description: `Payment to ${workspace.name}` },
          },
        },
      ],
      metadata: { invoice_id: invoice.id, workspace_id: invoice.workspace_id },
      payment_intent_data: { metadata: { invoice_id: invoice.id, workspace_id: invoice.workspace_id } },
      success_url: appUrl(`/i/${token}/confirm?session_id={CHECKOUT_SESSION_ID}`),
      cancel_url: appUrl(`/i/${token}?checkout=cancelled`),
      expires_at: minute * 60 + 60 * 60,
    },
    { idempotencyKey: `checkout:${invoice.id}:${amount}:${minute}` },
  );

  if (!session.url) return new NextResponse("Could not start checkout", { status: 502 });
  return NextResponse.redirect(session.url, { status: 303 });
}
