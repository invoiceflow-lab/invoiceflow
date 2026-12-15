import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { Card, PageHeader } from "@/components/ui/card";
import { requireWorkspacePage } from "@/lib/auth";
import { centsToInput } from "@/lib/money";
import { createClient } from "@/lib/supabase/server";
import { uuidSchema } from "@/lib/validation";
import { saveInvoiceAction } from "../../actions";
import { aiEnabled, loadClientOptions } from "../../form-data";
import { InvoiceForm } from "../../invoice-form";

export const metadata: Metadata = { title: "Edit invoice" };

export default async function EditInvoicePage({ params }: { params: Promise<{ workspaceId: string; invoiceId: string }> }) {
  const { workspaceId, invoiceId } = await params;
  await requireWorkspacePage(workspaceId, "member");
  if (!uuidSchema.safeParse(invoiceId).success) notFound();

  const supabase = await createClient();
  const [{ data: invoice }, { data: items }, clients] = await Promise.all([
    supabase.from("invoices").select("*").eq("id", invoiceId).eq("workspace_id", workspaceId).maybeSingle(),
    supabase.from("invoice_items").select("*").eq("invoice_id", invoiceId).order("position"),
    loadClientOptions(workspaceId),
  ]);
  if (!invoice) notFound();
  if (invoice.status === "paid") redirect(`/w/${workspaceId}/invoices/${invoiceId}`);

  return (
    <>
      <PageHeader title={`Edit ${invoice.number}`} />
      <Card className="p-6">
        <InvoiceForm
          workspaceId={workspaceId}
          clients={clients}
          aiEnabled={aiEnabled()}
          action={saveInvoiceAction.bind(null, workspaceId, invoice.id)}
          submitLabel="Save changes"
          initial={{
            clientId: invoice.client_id,
            currency: invoice.currency,
            issueDate: invoice.issue_date,
            dueDate: invoice.due_date,
            notes: invoice.notes ?? "",
            taxRate: String(Number(invoice.tax_rate)),
            discountType: invoice.discount_type,
            discountValue: invoice.discount_type === "percent" ? String(Number(invoice.discount_value)) : centsToInput(Number(invoice.discount_value)),
            items: (items ?? []).map((item) => ({
              key: item.id,
              description: item.description,
              quantity: String(Number(item.quantity)),
              unitPrice: centsToInput(item.unit_price_cents),
            })),
          }}
        />
      </Card>
    </>
  );
}
