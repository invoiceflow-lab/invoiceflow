import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { InvoiceView } from "@/components/invoice-view";
import { RateLimited } from "@/components/rate-limited";
import { loadInvoiceDocument } from "@/lib/invoices";
import { rateLimit } from "@/lib/rate-limit";
import { clientIp } from "@/lib/request";
import { LOGOS_BUCKET, signedUrl } from "@/lib/storage";
import { createAdminClient } from "@/lib/supabase/admin";

export const metadata: Metadata = { title: "Invoice", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

// Short links (invoiceflow.example.com/q/1234) that resolve to the shared
// invoice view without the long share token.
export default async function QuickInvoicePage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  if (!(await rateLimit("publicPage", `ip:${await clientIp()}`))) return <RateLimited />;

  const numeric = Number(code);
  if (!Number.isInteger(numeric) || numeric <= 0) notFound();

  const admin = createAdminClient();
  const { data: row } = await admin.from("invoices").select("id, status").eq("public_code", numeric).maybeSingle();
  if (!row || row.status === "draft") notFound();

  const doc = await loadInvoiceDocument(admin, { id: row.id });
  if (!doc) notFound();
  const logoUrl = doc.workspace.logo_path ? await signedUrl(LOGOS_BUCKET, doc.workspace.logo_path, { expiresIn: 300 }) : null;

  return (
    <main className="mx-auto max-w-4xl px-4 py-10">
      <InvoiceView doc={doc} logoUrl={logoUrl} />
      <p className="mt-8 text-center text-xs text-slate-400">Powered by InvoiceFlow</p>
    </main>
  );
}
