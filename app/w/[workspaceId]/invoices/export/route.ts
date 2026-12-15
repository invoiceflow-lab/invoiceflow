import { NextResponse, type NextRequest } from "next/server";
import { getMembership, getSessionUser } from "@/lib/auth";
import { toCsv } from "@/lib/csv";
import { createClient } from "@/lib/supabase/server";
import { statusSchema } from "@/lib/validation";

// CSV export of the invoice list with the same filters as the list page.
export async function GET(request: NextRequest, { params }: { params: Promise<{ workspaceId: string }> }) {
  const { workspaceId } = await params;
  if (!(await getSessionUser())) return new NextResponse("Unauthorized", { status: 401 });
  const membership = await getMembership(workspaceId);
  if (!membership) return new NextResponse("Not found", { status: 404 });

  const q = (request.nextUrl.searchParams.get("q") ?? "").slice(0, 100);
  const statusParam = statusSchema.safeParse(request.nextUrl.searchParams.get("status"));

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("search_invoices", {
    p_workspace_id: workspaceId,
    p_query: q || null,
    p_status: statusParam.success ? statusParam.data : null,
    p_limit: 5000,
    p_offset: 0,
  });
  if (error) return new NextResponse("Export failed", { status: 500 });

  const amount = (cents: number) => (cents / 100).toFixed(2);
  const csv = toCsv(
    ["Number", "Client", "Client email", "Status", "Currency", "Issue date", "Due date", "Subtotal", "Discount", "Tax", "Total", "Paid", "Paid at"],
    (data ?? []).map((row) => [
      row.number,
      row.client_name,
      row.client_email,
      row.status,
      row.currency,
      row.issue_date,
      row.due_date,
      amount(row.subtotal_cents),
      amount(row.discount_cents),
      amount(row.tax_cents),
      amount(row.total_cents),
      amount(row.amount_paid_cents),
      row.paid_at,
    ]),
  );

  const date = new Date().toISOString().slice(0, 10);
  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="invoices-${date}.csv"`,
      "Cache-Control": "private, no-store",
    },
  });
}
