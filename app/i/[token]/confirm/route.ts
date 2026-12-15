import { NextResponse, type NextRequest } from "next/server";
import { isPayable } from "@/lib/invoices";
import { findSharedInvoice } from "@/lib/public-access";
import { createAdminClient } from "@/lib/supabase/admin";

// Checkout return handler. Stripe sends the payer back here after Checkout;
// we record the payment and mark the invoice paid so the page reflects it
// immediately instead of waiting for the webhook.
export async function GET(request: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const result = await findSharedInvoice(token, "checkout");
  if (result.status !== "ok") {
    return NextResponse.redirect(new URL(`/i/${token}`, request.nextUrl.origin), { status: 303 });
  }

  const { invoice } = result.value;
  if (isPayable(invoice)) {
    const admin = createAdminClient();
    await admin.from("invoices").update({ status: "paid" }).eq("id", invoice.id);
  }

  return NextResponse.redirect(new URL(`/i/${token}?checkout=success`, request.nextUrl.origin), { status: 303 });
}
