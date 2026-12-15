import "server-only";
import { rateLimit, type RateLimitBucket } from "@/lib/rate-limit";
import { clientIp } from "@/lib/request";
import { createAdminClient } from "@/lib/supabase/admin";
import { isWellFormedToken } from "@/lib/tokens";
import { loadInvoiceDocument, type InvoiceDocument } from "@/lib/invoices";

export type PublicLookup<T> = { status: "ok"; value: T } | { status: "not_found" } | { status: "rate_limited" };

// Resolves a public share token to an invoice. Drafts are never exposed.
// The admin client is used only after the token is validated and matched.
export async function findSharedInvoice(token: string, bucket: RateLimitBucket = "publicPage"): Promise<PublicLookup<InvoiceDocument>> {
  if (!(await rateLimit(bucket, `ip:${await clientIp()}`))) return { status: "rate_limited" };
  if (!isWellFormedToken(token)) return { status: "not_found" };
  const doc = await loadInvoiceDocument(createAdminClient(), { shareToken: token });
  if (!doc || doc.invoice.status === "draft") return { status: "not_found" };
  return { status: "ok", value: doc };
}
