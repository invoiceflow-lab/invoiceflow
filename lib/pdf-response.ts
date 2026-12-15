import "server-only";
import type { InvoiceDocument } from "@/lib/invoices";
import { renderInvoicePdf } from "@/lib/pdf";
import { logoForWorkspace } from "@/lib/storage";

export async function invoicePdfResponse(doc: InvoiceDocument): Promise<Response> {
  const logo = await logoForWorkspace(doc.workspace.logo_path);
  const bytes = await renderInvoicePdf(doc, logo);
  const fileName = `${doc.invoice.number.replace(/[^\w.-]+/g, "_")}.pdf`;
  return new Response(Buffer.from(bytes), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${fileName}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
