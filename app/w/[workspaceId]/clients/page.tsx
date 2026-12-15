import type { Metadata } from "next";
import Link from "next/link";
import { ButtonLink } from "@/components/ui/button";
import { Card, EmptyState, PageHeader } from "@/components/ui/card";
import { hasRole, requireWorkspacePage } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Clients" };

export default async function ClientsPage({ params }: { params: Promise<{ workspaceId: string }> }) {
  const { workspaceId } = await params;
  const { membership } = await requireWorkspacePage(workspaceId);
  const supabase = await createClient();
  const { data: clients } = await supabase
    .from("clients")
    .select("id, name, company, email, created_at")
    .eq("workspace_id", workspaceId)
    .order("name");

  const canEdit = hasRole(membership.role, "member");

  return (
    <>
      <PageHeader
        title="Clients"
        description="Everyone you bill. Each client has a private portal link."
        actions={canEdit ? <ButtonLink href={`/w/${workspaceId}/clients/new`}>Add client</ButtonLink> : null}
      />
      <Card>
        {clients && clients.length > 0 ? (
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-100 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-5 py-3 font-medium">Name</th>
                <th className="hidden px-5 py-3 font-medium sm:table-cell">Company</th>
                <th className="hidden px-5 py-3 font-medium md:table-cell">Email</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {clients.map((client) => (
                <tr key={client.id} className="hover:bg-slate-50">
                  <td className="px-5 py-3">
                    <Link className="font-medium text-slate-900 hover:text-brand-700" href={`/w/${workspaceId}/clients/${client.id}`}>
                      {client.name}
                    </Link>
                  </td>
                  <td className="hidden px-5 py-3 text-slate-600 sm:table-cell">{client.company ?? "-"}</td>
                  <td className="hidden px-5 py-3 text-slate-600 md:table-cell">{client.email ?? "-"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <EmptyState
            title="No clients yet"
            description="Add a client before creating an invoice."
            action={canEdit ? <ButtonLink href={`/w/${workspaceId}/clients/new`}>Add client</ButtonLink> : null}
          />
        )}
      </Card>
    </>
  );
}
