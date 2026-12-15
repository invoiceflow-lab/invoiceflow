import { NextResponse } from "next/server";
import { getMembership, getSessionUser } from "@/lib/auth";
import { loadInvoiceDocument } from "@/lib/invoices";
import { invoicePdfResponse } from "@/lib/pdf-response";
import { createClient } from "@/lib/supabase/server";
import { uuidSchema } from "@/lib/validation";

export async function GET(_request: Request, { params }: { params: Promise<{ workspaceId: string; invoiceId: string }> }) {
  const { workspaceId, invoiceId } = await params;
  if (!(await getSessionUser())) return new NextResponse("Unauthorized", { status: 401 });
  if (!uuidSchema.safeParse(invoiceId).success || !(await getMembership(workspaceId))) {
    return new NextResponse("Not found", { status: 404 });
  }

  // User-scoped client: RLS guarantees the invoice belongs to a workspace the
  // user is a member of.
  const doc = await loadInvoiceDocument(await createClient(), { id: invoiceId, workspaceId });
  if (!doc) return new NextResponse("Not found", { status: 404 });
  return invoicePdfResponse(doc);
}
