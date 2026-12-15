import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, InvoiceStatus, Tables } from "@/lib/database.types";

type Client = SupabaseClient<Database>;

export type InvoiceDocument = {
  invoice: Tables<"invoices">;
  items: Tables<"invoice_items">[];
  client: Tables<"clients">;
  workspace: Tables<"workspaces">;
  attachments: Tables<"invoice_attachments">[];
};

// Loads everything needed to render an invoice. Works with either the
// user-scoped client (RLS applies) or the admin client (caller must have
// authorised access, e.g. via a share token).
export async function loadInvoiceDocument(
  supabase: Client,
  filter: { id: string; workspaceId?: string } | { shareToken: string },
): Promise<InvoiceDocument | null> {
  let query = supabase.from("invoices").select("*");
  if ("shareToken" in filter) {
    query = query.eq("share_token", filter.shareToken);
  } else {
    query = query.eq("id", filter.id);
    if (filter.workspaceId) query = query.eq("workspace_id", filter.workspaceId);
  }
  const { data: invoice } = await query.maybeSingle();
  if (!invoice) return null;

  const [items, client, workspace, attachments] = await Promise.all([
    supabase.from("invoice_items").select("*").eq("invoice_id", invoice.id).order("position"),
    supabase.from("clients").select("*").eq("id", invoice.client_id).single(),
    supabase.from("workspaces").select("*").eq("id", invoice.workspace_id).single(),
    supabase.from("invoice_attachments").select("*").eq("invoice_id", invoice.id).order("created_at"),
  ]);

  if (!client.data || !workspace.data) return null;
  return {
    invoice,
    items: items.data ?? [],
    client: client.data,
    workspace: workspace.data,
    attachments: attachments.data ?? [],
  };
}

export const STATUS_LABELS: Record<InvoiceStatus, string> = {
  draft: "Draft",
  sent: "Sent",
  paid: "Paid",
  overdue: "Overdue",
};

export function amountDueCents(invoice: Pick<Tables<"invoices">, "total_cents" | "amount_paid_cents">): number {
  return Math.max(invoice.total_cents - invoice.amount_paid_cents, 0);
}

export function isPayable(invoice: Pick<Tables<"invoices">, "status" | "total_cents" | "amount_paid_cents">): boolean {
  return (invoice.status === "sent" || invoice.status === "overdue") && amountDueCents(invoice) > 0;
}

export function formatDate(value: string | null | undefined): string {
  if (!value) return "-";
  // Dates (YYYY-MM-DD) are calendar dates; format them in UTC so they never
  // shift by a day depending on the server's timezone.
  const date = value.length === 10 ? new Date(`${value}T00:00:00Z`) : new Date(value);
  return new Intl.DateTimeFormat("en-US", { year: "numeric", month: "short", day: "numeric", timeZone: "UTC" }).format(date);
}
