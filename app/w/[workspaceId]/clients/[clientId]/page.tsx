import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionButton } from "@/components/action-button";
import { CopyButton } from "@/components/copy-button";
import { StatusBadge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
import { Card, CardHeader, EmptyState, PageHeader } from "@/components/ui/card";
import { hasRole, requireWorkspacePage } from "@/lib/auth";
import { appUrl } from "@/lib/env";
import { formatDate } from "@/lib/invoices";
import { formatMoney } from "@/lib/money";
import { createClient } from "@/lib/supabase/server";
import { uuidSchema } from "@/lib/validation";
import { deleteClientAction, resetPortalLinkAction, updateClientAction } from "../actions";
import { ClientForm } from "../client-form";

export const metadata: Metadata = { title: "Client" };

export default async function ClientPage({ params }: { params: Promise<{ workspaceId: string; clientId: string }> }) {
  const { workspaceId, clientId } = await params;
  const { membership } = await requireWorkspacePage(workspaceId);
  if (!uuidSchema.safeParse(clientId).success) notFound();

  const supabase = await createClient();
  const [{ data: client }, { data: invoices }] = await Promise.all([
    supabase.from("clients").select("*").eq("id", clientId).eq("workspace_id", workspaceId).maybeSingle(),
    supabase.rpc("search_invoices", { p_workspace_id: workspaceId, p_client_id: clientId, p_limit: 100 }),
  ]);
  if (!client) notFound();

  const canEdit = hasRole(membership.role, "member");
  const isOwner = membership.role === "owner";
  const portalUrl = appUrl(`/portal/${client.portal_token}`);

  return (
    <>
      <PageHeader
        title={client.name}
        description={client.company ?? undefined}
        actions={canEdit ? <ButtonLink href={`/w/${workspaceId}/invoices/new?client=${client.id}`}>New invoice</ButtonLink> : null}
      />
      <div className="grid gap-6 xl:grid-cols-3">
        <div className="space-y-6 xl:col-span-2">
          <Card>
            <CardHeader title="Details" />
            <div className="p-5">
              <ClientForm action={updateClientAction.bind(null, workspaceId, client.id)} client={client} readOnly={!canEdit} submitLabel="Save changes" />
            </div>
          </Card>
          <Card>
            <CardHeader title="Invoices" />
            {invoices && invoices.length > 0 ? (
              <ul className="divide-y divide-slate-100">
                {invoices.map((invoice) => (
                  <li key={invoice.id}>
                    <Link href={`/w/${workspaceId}/invoices/${invoice.id}`} className="flex items-center gap-4 px-5 py-3 text-sm hover:bg-slate-50">
                      <span className="w-28 font-medium">{invoice.number}</span>
                      <span className="flex-1 text-slate-500">Due {formatDate(invoice.due_date)}</span>
                      <StatusBadge status={invoice.status} />
                      <span className="w-28 text-right tabular-nums">{formatMoney(invoice.total_cents, invoice.currency)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState title="No invoices for this client yet" />
            )}
          </Card>
        </div>
        <div className="space-y-6">
          <Card>
            <CardHeader title="Client portal" description="A private page listing this client's sent invoices." />
            <div className="space-y-3 p-5">
              <p className="break-all rounded-lg bg-slate-50 px-3 py-2 font-mono text-xs text-slate-600">{portalUrl}</p>
              <div className="flex flex-wrap gap-2">
                <CopyButton value={portalUrl} />
                {canEdit ? (
                  <ActionButton
                    action={resetPortalLinkAction.bind(null, workspaceId, client.id)}
                    confirmMessage="Reset the portal link? The current link will stop working."
                  >
                    Reset link
                  </ActionButton>
                ) : null}
              </div>
            </div>
          </Card>
          {isOwner ? (
            <Card>
              <CardHeader title="Danger zone" />
              <div className="p-5">
                <ActionButton
                  variant="danger"
                  action={deleteClientAction.bind(null, workspaceId, client.id)}
                  confirmMessage={`Delete ${client.name}? This can not be undone.`}
                >
                  Delete client
                </ActionButton>
              </div>
            </Card>
          ) : null}
        </div>
      </div>
    </>
  );
}
