import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { InvoiceView } from "@/components/invoice-view";
import { RateLimited } from "@/components/rate-limited";
import { buttonClasses } from "@/components/ui/button";
import { formatBytes } from "@/lib/files";
import { amountDueCents, isPayable } from "@/lib/invoices";
import { formatMoney } from "@/lib/money";
import { findSharedInvoice } from "@/lib/public-access";
import { LOGOS_BUCKET, signedUrl } from "@/lib/storage";
import { isStripeConfigured } from "@/lib/stripe";

export const metadata: Metadata = { title: "Invoice", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function SharedInvoicePage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ checkout?: string }>;
}) {
  const { token } = await params;
  const { checkout } = await searchParams;
  const result = await findSharedInvoice(token);
  if (result.status === "rate_limited") return <RateLimited />;
  if (result.status === "not_found") notFound();

  const doc = result.value;
  const { invoice } = doc;
  const logoUrl = doc.workspace.logo_path ? await signedUrl(LOGOS_BUCKET, doc.workspace.logo_path, { expiresIn: 300 }) : null;
  const payable = isPayable(invoice) && isStripeConfigured();

  return (
    <main className="mx-auto max-w-4xl px-4 py-10">
      {checkout === "success" && invoice.status !== "paid" ? (
        <p role="status" className="mb-4 rounded-lg bg-emerald-50 px-4 py-3 text-sm text-emerald-800 ring-1 ring-emerald-200">
          Thank you! Your payment is being confirmed. This page will show the invoice as paid shortly.
        </p>
      ) : null}
      {checkout === "cancelled" ? (
        <p role="status" className="mb-4 rounded-lg bg-slate-100 px-4 py-3 text-sm text-slate-700">
          Payment was cancelled. You can try again whenever you&apos;re ready.
        </p>
      ) : null}

      <div className="mb-4 flex flex-wrap items-center justify-end gap-2">
        <a href={`/i/${token}/pdf`} className={buttonClasses("secondary")}>
          Download PDF
        </a>
        {payable ? (
          <form action={`/i/${token}/pay`} method="post">
            <button className={buttonClasses("primary")}>Pay {formatMoney(amountDueCents(invoice), invoice.currency)}</button>
          </form>
        ) : null}
      </div>

      <InvoiceView doc={doc} logoUrl={logoUrl} />

      {doc.attachments.length > 0 ? (
        <section className="mt-6 rounded-xl bg-white p-6 shadow-sm ring-1 ring-slate-200">
          <h2 className="text-sm font-semibold">Attachments</h2>
          <ul className="mt-2 divide-y divide-slate-100 text-sm">
            {doc.attachments.map((attachment) => (
              <li key={attachment.id} className="flex justify-between py-2">
                <a className="font-medium text-brand-700 hover:underline" href={`/i/${token}/attachments/${attachment.id}`}>
                  {attachment.file_name}
                </a>
                <span className="text-slate-500">{formatBytes(attachment.size_bytes)}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      <p className="mt-8 text-center text-xs text-slate-400">Powered by InvoiceFlow</p>
    </main>
  );
}
