import type { Metadata } from "next";
import Link from "next/link";
import { RevenueChart, type MonthlyPoint } from "@/components/revenue-chart";
import { StatusBadge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
import { Card, CardHeader, EmptyState, PageHeader, Stat } from "@/components/ui/card";
import { hasRole, requireWorkspacePage } from "@/lib/auth";
import type { InvoiceStatus } from "@/lib/database.types";
import { formatDate } from "@/lib/invoices";
import { formatMoney } from "@/lib/money";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Dashboard" };

type Dashboard = {
  currency: string;
  outstanding_cents: number;
  overdue_cents: number;
  paid_last_30_days_cents: number;
  draft_count: number;
  status_counts: Record<InvoiceStatus, number>;
  monthly: MonthlyPoint[];
};

export default async function DashboardPage({ params }: { params: Promise<{ workspaceId: string }> }) {
  const { workspaceId } = await params;
  const { membership } = await requireWorkspacePage(workspaceId);
  const supabase = await createClient();

  const [{ data: stats }, { data: recent }, { data: revenue }] = await Promise.all([
    supabase.rpc("workspace_dashboard", { p_workspace_id: workspaceId }),
    supabase.rpc("search_invoices", { p_workspace_id: workspaceId, p_limit: 6 }),
    supabase.rpc("workspace_revenue_report", { p_workspace_id: workspaceId }),
  ]);
  const dashboard = stats as unknown as Dashboard | null;
  const currency = dashboard?.currency ?? "USD";
  const revenueRows = revenue ?? [];

  const { data: benchmark } = await supabase.rpc("revenue_benchmark", { p_workspace_id: workspaceId, p_currency: currency });
  const bench = benchmark as unknown as { currency: string; your_paid_cents: number; peer_count: number; peer_paid_cents: number } | null;
  const peerHint = bench && bench.peer_count > 0 ? `${bench.peer_count} peers on ${currency}` : undefined;
  const counts = dashboard?.status_counts ?? { draft: 0, sent: 0, paid: 0, overdue: 0 };
  const statusOrder: InvoiceStatus[] = ["draft", "sent", "overdue", "paid"];
  const totalCount = statusOrder.reduce((sum, s) => sum + (counts[s] ?? 0), 0);

  return (
    <>
      <PageHeader
        title={membership.workspaceName}
        description={`Overview in ${currency}. Invoices in other currencies are not included in these totals.`}
        actions={hasRole(membership.role, "member") ? <ButtonLink href={`/w/${workspaceId}/invoices/new`}>New invoice</ButtonLink> : null}
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Outstanding" value={formatMoney(dashboard?.outstanding_cents ?? 0, currency)} hint="Sent and overdue, unpaid" />
        <Stat label="Overdue" value={formatMoney(dashboard?.overdue_cents ?? 0, currency)} />
        <Stat label="Paid (30 days)" value={formatMoney(dashboard?.paid_last_30_days_cents ?? 0, currency)} hint={peerHint} />
        <Stat label="Drafts" value={String(dashboard?.draft_count ?? 0)} hint="Not yet sent" />
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader title="Last 12 months" description="Invoiced by issue date, paid by payment date" />
          <div className="px-3 py-4 sm:px-5">
            <RevenueChart data={dashboard?.monthly ?? []} currency={currency} />
          </div>
        </Card>

        <Card>
          <CardHeader title="Invoices by status" description={`${totalCount} total, all currencies`} />
          <ul className="space-y-4 px-5 py-5">
            {statusOrder.map((status) => {
              const count = counts[status] ?? 0;
              const share = totalCount ? Math.round((count / totalCount) * 100) : 0;
              return (
                <li key={status}>
                  <div className="mb-1 flex items-center justify-between text-sm">
                    <StatusBadge status={status} />
                    <span className="tabular-nums text-slate-700">
                      {count} <span className="text-slate-400">({share}%)</span>
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-100" aria-hidden>
                    <div className="h-2 rounded-full bg-slate-500" style={{ width: `${share}%` }} />
                  </div>
                </li>
              );
            })}
          </ul>
        </Card>
      </div>

      {revenueRows.length > 0 ? (
        <Card className="mt-6">
          <CardHeader title="Revenue by currency" description="Lifetime, across all of this workspace's invoices" />
          <ul className="divide-y divide-slate-100 text-sm">
            {revenueRows.map((row) => (
              <li key={row.currency} className="flex items-center justify-between px-5 py-2">
                <span className="font-medium">{row.currency}</span>
                <span className="tabular-nums text-slate-600">
                  {row.paid_count}/{row.invoice_count} paid · {formatMoney(row.total_paid_cents, row.currency)}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      <Card className="mt-6">
        <CardHeader
          title="Recent invoices"
          actions={
            <Link href={`/w/${workspaceId}/invoices`} className="text-sm font-medium text-brand-700 hover:underline">
              View all
            </Link>
          }
        />
        {recent && recent.length > 0 ? (
          <ul className="divide-y divide-slate-100">
            {recent.map((invoice) => (
              <li key={invoice.id}>
                <Link href={`/w/${workspaceId}/invoices/${invoice.id}`} className="flex items-center gap-4 px-5 py-3 text-sm hover:bg-slate-50">
                  <span className="w-28 shrink-0 font-medium">{invoice.number}</span>
                  <span className="min-w-0 flex-1 truncate text-slate-600">{invoice.client_name}</span>
                  <span className="hidden text-slate-500 sm:inline">{formatDate(invoice.due_date)}</span>
                  <StatusBadge status={invoice.status} />
                  <span className="w-28 text-right tabular-nums">{formatMoney(invoice.total_cents, invoice.currency)}</span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState title="No invoices yet" description="Create your first invoice to see it here." />
        )}
      </Card>
    </>
  );
}
