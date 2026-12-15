import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { uuidSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

type ResendEvent = {
  type?: string;
  data?: { invoice_id?: string; email_id?: string };
};

// Resend delivery webhook: tracks when invoice emails are delivered so the
// invoice can be shown as sent.
export async function POST(request: NextRequest) {
  let event: ResendEvent;
  try {
    event = (await request.json()) as ResendEvent;
  } catch {
    return new NextResponse("Bad request", { status: 400 });
  }

  const invoiceId = event.data?.invoice_id;
  if (!invoiceId || !uuidSchema.safeParse(invoiceId).success) {
    return NextResponse.json({ received: true });
  }

  if (event.type === "email.delivered" || event.type === "email.sent") {
    const admin = createAdminClient();
    const { data: invoice } = await admin.from("invoices").select("id, status").eq("id", invoiceId).maybeSingle();
    if (invoice && invoice.status === "draft") {
      await admin.from("invoices").update({ status: "sent" }).eq("id", invoice.id);
    }
  }

  return NextResponse.json({ received: true });
}
