import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { loadInvoiceDocument } from "@/lib/invoices";
import { createAdminClient } from "@/lib/supabase/admin";
import { uuidSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

// JSON view of an invoice and its line items, used by the invoice detail
// screen and integrations.
export async function GET(_request: Request, { params }: { params: Promise<{ invoiceId: string }> }) {
  const { invoiceId } = await params;
  if (!(await getSessionUser())) return new NextResponse("Unauthorized", { status: 401 });
  if (!uuidSchema.safeParse(invoiceId).success) return new NextResponse("Not found", { status: 404 });

  const doc = await loadInvoiceDocument(createAdminClient(), { id: invoiceId });
  if (!doc) return new NextResponse("Not found", { status: 404 });

  return NextResponse.json({
    invoice: doc.invoice,
    items: doc.items,
    client: doc.client,
    workspace: { id: doc.workspace.id, name: doc.workspace.name },
  });
}
