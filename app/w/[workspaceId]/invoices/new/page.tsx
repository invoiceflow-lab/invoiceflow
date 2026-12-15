import type { Metadata } from "next";
import { ButtonLink } from "@/components/ui/button";
import { Card, EmptyState, PageHeader } from "@/components/ui/card";
import { requireWorkspacePage } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { saveInvoiceAction } from "../actions";
import { aiEnabled, isoDate, loadClientOptions } from "../form-data";
import { InvoiceForm } from "../invoice-form";

export const metadata: Metadata = { title: "New invoice" };

export default async function NewInvoicePage({
  params,
  searchParams,
}: {
  params: Promise<{ workspaceId: string }>;
  searchParams: Promise<{ client?: string }>;
}) {
  const { workspaceId } = await params;
  const { client } = await searchParams;
  await requireWorkspacePage(workspaceId, "member");

  const supabase = await createClient();
  const [clients, { data: workspace }] = await Promise.all([
    loadClientOptions(workspaceId),
    supabase.from("workspaces").select("default_currency, default_tax_rate").eq("id", workspaceId).single(),
  ]);

  if (clients.length === 0) {
    return (
      <>
        <PageHeader title="New invoice" />
        <Card>
          <EmptyState
            title="Add a client first"
            description="Invoices are always addressed to a client."
            action={<ButtonLink href={`/w/${workspaceId}/clients/new`}>Add client</ButtonLink>}
          />
        </Card>
      </>
    );
  }

  const today = new Date();
  const due = new Date(today.getTime() + 30 * 24 * 60 * 60 * 1000);

  return (
    <>
      <PageHeader title="New invoice" description="Saved as a draft. You can send it from the next screen." />
      <Card className="p-6">
        <InvoiceForm
          workspaceId={workspaceId}
          clients={clients}
          aiEnabled={aiEnabled()}
          action={saveInvoiceAction.bind(null, workspaceId, null)}
          submitLabel="Save draft"
          initial={{
            clientId: clients.some((c) => c.id === client) ? client! : "",
            currency: workspace?.default_currency ?? "USD",
            issueDate: isoDate(today),
            dueDate: isoDate(due),
            notes: "",
            taxRate: String(workspace?.default_tax_rate ?? 0),
            discountType: "fixed",
            discountValue: "0",
            items: [{ key: "item-0", description: "", quantity: "1", unitPrice: "" }],
          }}
        />
      </Card>
    </>
  );
}
