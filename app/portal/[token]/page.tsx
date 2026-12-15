import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { RateLimited } from "@/components/rate-limited";
import { StatusBadge } from "@/components/ui/badge";
import { Card, EmptyState } from "@/components/ui/card";
import { amountDueCents, formatDate } from "@/lib/invoices";
import { formatMoney } from "@/lib/money";
import { rateLimit } from "@/lib/rate-limit";
import { clientIp } from "@/lib/request";
import { createAdminClient } from "@/lib/supabase/admin";
import { isWellFormedToken } from "@/lib/tokens";

export const metadata: Metadata = { title: "Your invoices", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

// Client portal: everything is scoped by the client's own portal token, so a
// client only ever sees their own (non-draft) invoices.
export default async function PortalPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!(await rateLimit("publicPage", `ip:${await clientIp()}`))) return <RateLimited />;
  if (!isWellFormedToken(token)) notFound();

  const admin = createAdminClient();
  const { data: client } = await admin.from("clients").select("id, name, company, workspace_id").eq("portal_token", token).maybeSingle();
  if (!client) notFound();

  const [{ data: workspace }, { data: invoices }] = await Promise.all([
    admin.from("workspaces").select("name").eq("id", client.workspace_id).single(),
    admin
      .from("invoices")
      .select("number, status, issue_date, due_date, total_cents, amount_paid_cents, currency, share_token")
      .eq("client_id", client.id)
      .eq("workspace_id", client.workspace_id)
      .neq("status", "draft")
      .order("issue_date", { ascending: false }),
  ]);

  const outstanding = (invoices ?? []).filter((i) => i.status === "sent" || i.status === "overdue");

  return (
    <main className="mx-auto max-w-3xl px-4 py-12">
      <p className="text-sm text-slate-500">{workspace?.name}</p>
      <h1 className="mt-1 text-2xl font-semibold tracking-tight">Invoices for {client.company ?? client.name}</h1>
      {outstanding.length > 0 ? (
        <p className="mt-2 text-sm text-slate-600">
          {outstanding.length} invoice{outstanding.length === 1 ? "" : "s"} awaiting payment.
        </p>
      ) : null}

      <Card className="mt-6">
        {invoices && invoices.length > 0 ? (
          <ul className="divide-y divide-slate-100">
            {invoices.map((invoice) => (
              <li key={invoice.number}>
                <Link href={`/i/${invoice.share_token}`} className="flex flex-wrap items-center gap-4 px-5 py-4 text-sm hover:bg-slate-50">
                  <span className="w-28 font-medium">{invoice.number}</span>
                  <span className="flex-1 text-slate-500">
                    Issued {formatDate(invoice.issue_date)} · Due {formatDate(invoice.due_date)}
                  </span>
                  <StatusBadge status={invoice.status} />
                  <span className="w-32 text-right tabular-nums">
                    {invoice.status === "paid" ? formatMoney(invoice.total_cents, invoice.currency) : `${formatMoney(amountDueCents(invoice), invoice.currency)} due`}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState title="No invoices yet" />
        )}
      </Card>
      <p className="mt-8 text-center text-xs text-slate-400">Powered by InvoiceFlow. Keep this link private.</p>
    </main>
  );
}
