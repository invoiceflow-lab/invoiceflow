import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionButton } from "@/components/action-button";
import { CopyButton } from "@/components/copy-button";
import { InvoiceView } from "@/components/invoice-view";
import { buttonClasses, ButtonLink } from "@/components/ui/button";
import { Card, CardHeader, PageHeader } from "@/components/ui/card";
import { hasRole, requireWorkspacePage } from "@/lib/auth";
import { appUrl } from "@/lib/env";
import { formatBytes } from "@/lib/files";
import { formatDate, loadInvoiceDocument } from "@/lib/invoices";
import { formatMoney } from "@/lib/money";
import { LOGOS_BUCKET, signedUrl } from "@/lib/storage";
import { createClient } from "@/lib/supabase/server";
import { uuidSchema } from "@/lib/validation";
import {
  deleteAttachmentAction,
  deleteInvoiceAction,
  resetShareLinkAction,
  sendInvoiceAction,
  setInvoiceStatusAction,
  updateInvoiceNotesAction,
} from "../actions";
import { AttachmentUploader } from "../attachment-uploader";
import { NotesForm } from "../notes-form";

export const metadata: Metadata = { title: "Invoice" };

export default async function InvoicePage({ params }: { params: Promise<{ workspaceId: string; invoiceId: string }> }) {
  const { workspaceId, invoiceId } = await params;
  const { membership } = await requireWorkspacePage(workspaceId);
  if (!uuidSchema.safeParse(invoiceId).success) notFound();

  const supabase = await createClient();
  const doc = await loadInvoiceDocument(supabase, { id: invoiceId, workspaceId });
  if (!doc) notFound();
  const { invoice, attachments } = doc;

  const { data: payments } = await supabase
    .from("payments")
    .select("id, amount_cents, currency, created_at")
    .eq("invoice_id", invoice.id)
    .order("created_at");

  const logoUrl = doc.workspace.logo_path ? await signedUrl(LOGOS_BUCKET, doc.workspace.logo_path, { expiresIn: 300 }) : null;
  const canEdit = hasRole(membership.role, "member");
  const isOwner = membership.role === "owner";
  const shareUrl = appUrl(`/i/${invoice.share_token}`);
  const base = `/w/${workspaceId}/invoices/${invoice.id}`;
  const canDelete = invoice.amount_paid_cents === 0 && invoice.status !== "paid" && (invoice.status === "draft" || isOwner);

  return (
    <>
      <PageHeader
        title={invoice.number}
        description={`${doc.client.name} · ${formatMoney(invoice.total_cents, invoice.currency)}`}
        actions={
          <>
            <a href={`${base}/pdf`} className={buttonClasses("secondary")}>
              Download PDF
            </a>
            {canEdit && invoice.status !== "paid" ? (
              <ButtonLink href={`${base}/edit`} variant="secondary">
                Edit
              </ButtonLink>
            ) : null}
            {canEdit && invoice.status !== "paid" ? (
              <ActionButton variant="primary" size="md" action={sendInvoiceAction.bind(null, workspaceId, invoice.id)} pendingText="Sending…">
                {invoice.status === "draft" ? "Send invoice" : "Resend email"}
              </ActionButton>
            ) : null}
          </>
        }
      />

      <div className="grid gap-6 xl:grid-cols-3">
        <div className="xl:col-span-2">
          <InvoiceView doc={doc} logoUrl={logoUrl} />
        </div>

        <div className="space-y-6">
          <Card>
            <CardHeader title="Share link" description={invoice.status === "draft" ? "Available once the invoice is sent." : "Clients can view, download and pay here."} />
            <div className="space-y-3 p-5">
              <p className="break-all rounded-lg bg-slate-50 px-3 py-2 font-mono text-xs text-slate-600">{shareUrl}</p>
              <div className="flex flex-wrap gap-2">
                <CopyButton value={shareUrl} />
                {canEdit ? (
                  <ActionButton action={resetShareLinkAction.bind(null, workspaceId, invoice.id)} confirmMessage="Reset the share link? The current link will stop working.">
                    Reset link
                  </ActionButton>
                ) : null}
              </div>
            </div>
          </Card>

          <Card>
            <CardHeader title="Attachments" />
            <div className="space-y-4 p-5">
              {attachments.length > 0 ? (
                <ul className="divide-y divide-slate-100 text-sm">
                  {attachments.map((attachment) => (
                    <li key={attachment.id} className="flex items-center justify-between gap-3 py-2">
                      <a href={`${base}/attachments/${attachment.id}`} className="min-w-0 truncate font-medium text-brand-700 hover:underline">
                        {attachment.file_name}
                      </a>
                      <span className="flex shrink-0 items-center gap-3 text-xs text-slate-500">
                        {formatBytes(attachment.size_bytes)}
                        {canEdit ? (
                          <ActionButton
                            variant="ghost"
                            action={deleteAttachmentAction.bind(null, workspaceId, invoice.id, attachment.id)}
                            confirmMessage={`Remove ${attachment.file_name}?`}
                          >
                            Remove
                          </ActionButton>
                        ) : null}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-slate-500">No attachments.</p>
              )}
              {canEdit ? <AttachmentUploader workspaceId={workspaceId} invoiceId={invoice.id} /> : null}
            </div>
          </Card>

          <Card>
            <CardHeader title="Notes" description="Shown on the invoice and its public page." />
            <NotesForm action={updateInvoiceNotesAction.bind(null, workspaceId, invoice.id)} notes={invoice.notes ?? ""} />
          </Card>

          <Card>
            <CardHeader title="Payment" />
            <div className="space-y-3 p-5 text-sm">
              {payments && payments.length > 0 ? (
                <ul className="space-y-1">
                  {payments.map((payment) => (
                    <li key={payment.id} className="flex justify-between">
                      <span className="text-slate-500">Online, {formatDate(payment.created_at)}</span>
                      <span className="tabular-nums">{formatMoney(payment.amount_cents, payment.currency)}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-slate-500">{invoice.status === "paid" ? `Marked paid on ${formatDate(invoice.paid_at)}.` : "No payments recorded yet."}</p>
              )}
              {canEdit ? (
                <div className="flex flex-wrap gap-2 pt-1">
                  {invoice.status === "sent" || invoice.status === "overdue" ? (
                    <ActionButton action={setInvoiceStatusAction.bind(null, workspaceId, invoice.id, "paid")} confirmMessage="Mark this invoice as paid (e.g. bank transfer received)?">
                      Mark as paid
                    </ActionButton>
                  ) : null}
                  {invoice.status !== "draft" && (payments?.length ?? 0) === 0 ? (
                    <ActionButton action={setInvoiceStatusAction.bind(null, workspaceId, invoice.id, "draft")} confirmMessage="Move this invoice back to draft?">
                      Revert to draft
                    </ActionButton>
                  ) : null}
                </div>
              ) : null}
            </div>
          </Card>

          {canEdit && canDelete ? (
            <Card>
              <CardHeader title="Danger zone" />
              <div className="p-5">
                <ActionButton variant="danger" action={deleteInvoiceAction.bind(null, workspaceId, invoice.id)} confirmMessage={`Delete ${invoice.number}? This can not be undone.`}>
                  Delete invoice
                </ActionButton>
              </div>
            </Card>
          ) : null}

          <p className="text-center text-xs text-slate-400">
            <Link href={`/w/${workspaceId}/activity?entity=${invoice.id}`} className="hover:underline">
              View history
            </Link>
          </p>
        </div>
      </div>
    </>
  );
}
