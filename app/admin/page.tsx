import type { Metadata } from "next";
import Link from "next/link";
import { Card, CardHeader, PageHeader, Stat } from "@/components/ui/card";
import { requirePlatformAdmin } from "@/lib/auth";
import { formatDate } from "@/lib/invoices";
import { formatMoney } from "@/lib/money";
import { createAdminClient } from "@/lib/supabase/admin";
import { AddAdminForm } from "./admin-forms";

export const metadata: Metadata = { title: "Platform admin", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

// Service-role queries across all tenants: call only after requirePlatformAdmin().
async function loadOverview() {
  const db = createAdminClient();
  const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();

  const [users, workspaces, invoices, overdue, recentPayments, workspaceRows, recentUsers] = await Promise.all([
    db.from("profiles").select("id", { count: "exact", head: true }),
    db.from("workspaces").select("id", { count: "exact", head: true }),
    db.from("invoices").select("id", { count: "exact", head: true }),
    db.from("invoices").select("id", { count: "exact", head: true }).eq("status", "overdue"),
    db.from("payments").select("amount_cents, currency").gte("created_at", since).limit(10000),
    db.rpc("admin_workspace_overview", { p_limit: 50 }),
    db.from("profiles").select("id, email, created_at").order("created_at", { ascending: false }).limit(10),
  ]);

  return { users, workspaces, invoices, overdue, recentPayments, workspaceRows, recentUsers };
}

// Platform staff only. The admin check runs before any service-role query;
// non-staff get a 404 so the page's existence is not revealed.
export default async function AdminPage() {
  const admin = await requirePlatformAdmin();
  const { users, workspaces, invoices, overdue, recentPayments, workspaceRows, recentUsers } = await loadOverview();

  const volumeByCurrency = new Map<string, number>();
  for (const p of recentPayments.data ?? []) volumeByCurrency.set(p.currency, (volumeByCurrency.get(p.currency) ?? 0) + p.amount_cents);

  return (
    <main className="mx-auto max-w-6xl px-4 py-8 sm:px-8">
      <PageHeader
        title="Platform admin"
        description={`Signed in as ${admin.email}. Read-only overview across all tenants.`}
        actions={
          <Link href="/app" className="text-sm font-medium text-brand-700 hover:underline">
            Back to app
          </Link>
        }
      />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Users" value={String(users.count ?? 0)} />
        <Stat label="Workspaces" value={String(workspaces.count ?? 0)} />
        <Stat label="Invoices" value={String(invoices.count ?? 0)} hint={`${overdue.count ?? 0} overdue`} />
        <Stat
          label="Online payments (30 days)"
          value={String(recentPayments.data?.length ?? 0)}
          hint={[...volumeByCurrency].map(([currency, cents]) => formatMoney(cents, currency)).join(" · ") || "No volume"}
        />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader title="Workspaces" description="Most recent 50" />
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-100 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-5 py-2 font-medium">Name</th>
                  <th className="px-5 py-2 font-medium">Currency</th>
                  <th className="px-5 py-2 text-right font-medium">Members</th>
                  <th className="px-5 py-2 text-right font-medium">Invoices</th>
                  <th className="px-5 py-2 font-medium">Created</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(workspaceRows.data ?? []).map((w) => (
                  <tr key={w.id}>
                    <td className="px-5 py-2 font-medium">{w.name}</td>
                    <td className="px-5 py-2 text-slate-600">{w.default_currency}</td>
                    <td className="px-5 py-2 text-right tabular-nums">{w.member_count}</td>
                    <td className="px-5 py-2 text-right tabular-nums">
                      {w.invoice_count} <span className="text-slate-400">({w.paid_count} paid)</span>
                    </td>
                    <td className="px-5 py-2 text-slate-600">{formatDate(w.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
        <Card>
          <CardHeader title="Recent sign-ups" />
          <ul className="divide-y divide-slate-100 text-sm">
            {(recentUsers.data ?? []).map((u) => (
              <li key={u.id} className="flex justify-between gap-3 px-5 py-2">
                <span className="truncate">{u.email}</span>
                <span className="shrink-0 text-slate-500">{formatDate(u.created_at)}</span>
              </li>
            ))}
          </ul>
        </Card>
      </div>

      <Card className="mt-6">
        <CardHeader title="Platform admins" description="Grant another staff member access to this dashboard." />
        <AddAdminForm />
      </Card>
    </main>
  );
}
