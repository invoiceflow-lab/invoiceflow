import type { InvoiceDocument } from "@/lib/invoices";
import { amountDueCents, formatDate } from "@/lib/invoices";
import { formatMoney } from "@/lib/money";
import { StatusBadge } from "@/components/ui/badge";

// Read-only invoice rendering shared by the workspace view and public pages.
export function InvoiceView({ doc, logoUrl }: { doc: InvoiceDocument; logoUrl?: string | null }) {
  const { invoice, items, client, workspace } = doc;
  const money = (cents: number) => formatMoney(cents, invoice.currency);

  return (
    <article className="rounded-xl bg-white p-6 shadow-sm ring-1 ring-slate-200 sm:p-10">
      <header className="flex flex-wrap items-start justify-between gap-6">
        <div>
          {logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL, not optimisable
            <img src={logoUrl} alt={`${workspace.name} logo`} className="mb-3 max-h-12 max-w-[160px] object-contain" />
          ) : null}
          <p className="text-lg font-semibold">{workspace.name}</p>
          {workspace.address ? <p className="whitespace-pre-line text-sm text-slate-500">{workspace.address}</p> : null}
          {workspace.business_email ? <p className="text-sm text-slate-500">{workspace.business_email}</p> : null}
          {workspace.tax_id ? <p className="text-sm text-slate-500">Tax ID: {workspace.tax_id}</p> : null}
        </div>
        <div className="text-right">
          <p className="text-2xl font-semibold tracking-tight text-brand-700">Invoice</p>
          <p className="mt-1 font-medium">{invoice.number}</p>
          <div className="mt-2">
            <StatusBadge status={invoice.status} />
          </div>
          <dl className="mt-3 grid grid-cols-2 gap-x-4 text-sm">
            <dt className="text-slate-500">Issued</dt>
            <dd>{formatDate(invoice.issue_date)}</dd>
            <dt className="text-slate-500">Due</dt>
            <dd>{formatDate(invoice.due_date)}</dd>
          </dl>
        </div>
      </header>

      <section className="mt-8">
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Bill to</p>
        <p className="mt-1 font-medium">{client.name}</p>
        {client.company ? <p className="text-sm text-slate-600">{client.company}</p> : null}
        {client.email ? <p className="text-sm text-slate-600">{client.email}</p> : null}
        {client.address ? <p className="whitespace-pre-line text-sm text-slate-600">{client.address}</p> : null}
      </section>

      <div className="mt-8 overflow-x-auto">
        <table className="w-full min-w-[520px] text-left text-sm">
          <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
            <tr>
              <th className="py-2 font-medium">Description</th>
              <th className="py-2 text-right font-medium">Qty</th>
              <th className="py-2 text-right font-medium">Unit price</th>
              <th className="py-2 text-right font-medium">Amount</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {items.map((item) => (
              <tr key={item.id}>
                <td className="whitespace-pre-line py-3 pr-4">{item.description}</td>
                <td className="py-3 text-right tabular-nums">{Number(item.quantity).toLocaleString("en-US", { maximumFractionDigits: 2 })}</td>
                <td className="py-3 text-right tabular-nums">{money(item.unit_price_cents)}</td>
                <td className="py-3 text-right tabular-nums">{money(item.amount_cents)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <dl className="ml-auto mt-6 max-w-xs space-y-1 text-sm">
        <div className="flex justify-between">
          <dt className="text-slate-500">Subtotal</dt>
          <dd className="tabular-nums">{money(invoice.subtotal_cents)}</dd>
        </div>
        {invoice.discount_cents > 0 ? (
          <div className="flex justify-between">
            <dt className="text-slate-500">Discount{invoice.discount_type === "percent" ? ` (${Number(invoice.discount_value)}%)` : ""}</dt>
            <dd className="tabular-nums">-{money(invoice.discount_cents)}</dd>
          </div>
        ) : null}
        <div className="flex justify-between">
          <dt className="text-slate-500">Tax ({Number(invoice.tax_rate)}%)</dt>
          <dd className="tabular-nums">{money(invoice.tax_cents)}</dd>
        </div>
        <div className="flex justify-between border-t border-slate-200 pt-2 text-base font-semibold">
          <dt>Total</dt>
          <dd className="tabular-nums">{money(invoice.total_cents)}</dd>
        </div>
        {invoice.amount_paid_cents > 0 ? (
          <>
            <div className="flex justify-between">
              <dt className="text-slate-500">Paid</dt>
              <dd className="tabular-nums">-{money(invoice.amount_paid_cents)}</dd>
            </div>
            <div className="flex justify-between font-semibold">
              <dt>Amount due</dt>
              <dd className="tabular-nums">{money(amountDueCents(invoice))}</dd>
            </div>
          </>
        ) : null}
      </dl>

      {invoice.notes ? (
        <section className="mt-8">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Notes</p>
          <div className="mt-1 whitespace-pre-line text-sm text-slate-700" dangerouslySetInnerHTML={{ __html: invoice.notes }} />
        </section>
      ) : null}
      {workspace.bank_details ? (
        <section className="mt-6">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Payment details</p>
          <p className="mt-1 whitespace-pre-line text-sm text-slate-700">{workspace.bank_details}</p>
        </section>
      ) : null}
    </article>
  );
}
