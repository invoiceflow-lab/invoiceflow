import type { Metadata } from "next";
import Link from "next/link";
import { StatusBadge } from "@/components/ui/badge";
import { buttonClasses, ButtonLink } from "@/components/ui/button";
import { Card, EmptyState, PageHeader } from "@/components/ui/card";
import { Input, Select } from "@/components/ui/form";
import { hasRole, requireWorkspacePage } from "@/lib/auth";
import { formatDate } from "@/lib/invoices";
import { formatMoney } from "@/lib/money";
import { createClient } from "@/lib/supabase/server";
import { statusSchema } from "@/lib/validation";

export const metadata: Metadata = { title: "Invoices" };

const PAGE_SIZE = 25;

export default async function InvoicesPage({
  params,
  searchParams,
}: {
  params: Promise<{ workspaceId: string }>;
  searchParams: Promise<{ q?: string; status?: string; page?: string }>;
}) {
  const { workspaceId } = await params;
  const sp = await searchParams;
  const { membership } = await requireWorkspacePage(workspaceId);

  const q = (sp.q ?? "").slice(0, 100);
  const status = statusSchema.safeParse(sp.status).success ? statusSchema.parse(sp.status) : null;
  const page = Math.max(1, Math.min(1000, Number.parseInt(sp.page ?? "1", 10) || 1));

  const supabase = await createClient();
  const { data: invoices } = await supabase.rpc("search_invoices", {
    p_workspace_id: workspaceId,
    p_query: q || null,
    p_status: status,
    p_limit: PAGE_SIZE,
    p_offset: (page - 1) * PAGE_SIZE,
  });
  const total = invoices?.[0]?.total_count ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const query = (overrides: Record<string, string | number | null>) => {
    const params = new URLSearchParams();
    const merged = { q: q || null, status, page: null, ...overrides };
    for (const [key, value] of Object.entries(merged)) if (value) params.set(key, String(value));
    const text = params.toString();
    return text ? `?${text}` : "";
  };

  return (
    <>
      <PageHeader
        title="Invoices"
        actions={
          <>
            <a href={`/w/${workspaceId}/invoices/export${query({})}`} className={buttonClasses("secondary")}>
              Export CSV
            </a>
            {hasRole(membership.role, "member") ? <ButtonLink href={`/w/${workspaceId}/invoices/new`}>New invoice</ButtonLink> : null}
          </>
        }
      />

      <form className="mb-4 flex flex-wrap gap-2" role="search">
        <Input name="q" defaultValue={q} placeholder="Search number, client or notes" aria-label="Search invoices" className="max-w-xs" />
        <Select name="status" defaultValue={status ?? ""} aria-label="Filter by status" className="w-40">
          <option value="">All statuses</option>
          <option value="draft">Draft</option>
          <option value="sent">Sent</option>
          <option value="overdue">Overdue</option>
          <option value="paid">Paid</option>
        </Select>
        <button className={buttonClasses("secondary")}>Apply</button>
        {q || status ? (
          <Link href={`/w/${workspaceId}/invoices`} className={buttonClasses("ghost")}>
            Clear
          </Link>
        ) : null}
      </form>

      <Card>
        {invoices && invoices.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead className="border-b border-slate-100 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-5 py-3 font-medium">Number</th>
                  <th className="px-5 py-3 font-medium">Client</th>
                  <th className="px-5 py-3 font-medium">Issued</th>
                  <th className="px-5 py-3 font-medium">Due</th>
                  <th className="px-5 py-3 font-medium">Status</th>
                  <th className="px-5 py-3 text-right font-medium">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {invoices.map((invoice) => (
                  <tr key={invoice.id} className="hover:bg-slate-50">
                    <td className="px-5 py-3">
                      <Link href={`/w/${workspaceId}/invoices/${invoice.id}`} className="font-medium text-slate-900 hover:text-brand-700">
                        {invoice.number}
                      </Link>
                    </td>
                    <td className="px-5 py-3 text-slate-600">{invoice.client_name}</td>
                    <td className="px-5 py-3 text-slate-600">{formatDate(invoice.issue_date)}</td>
                    <td className="px-5 py-3 text-slate-600">{formatDate(invoice.due_date)}</td>
                    <td className="px-5 py-3">
                      <StatusBadge status={invoice.status} />
                    </td>
                    <td className="px-5 py-3 text-right tabular-nums">{formatMoney(invoice.total_cents, invoice.currency)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState title={q || status ? "No invoices match your filters" : "No invoices yet"} />
        )}
      </Card>

      {pages > 1 ? (
        <nav className="mt-4 flex items-center justify-between text-sm" aria-label="Pagination">
          <span className="text-slate-500">
            Page {page} of {pages} · {total} invoices
          </span>
          <div className="flex gap-2">
            {page > 1 ? (
              <Link className={buttonClasses("secondary", "sm")} href={`/w/${workspaceId}/invoices${query({ page: page - 1 })}`}>
                Previous
              </Link>
            ) : null}
            {page < pages ? (
              <Link className={buttonClasses("secondary", "sm")} href={`/w/${workspaceId}/invoices${query({ page: page + 1 })}`}>
                Next
              </Link>
            ) : null}
          </div>
        </nav>
      ) : null}
    </>
  );
}
