import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";
import type { InvoiceDocument } from "@/lib/invoices";
import { renderInvoicePdf, toWinAnsi } from "@/lib/pdf";

const now = "2026-01-01T00:00:00Z";

function sampleDoc(itemCount: number): InvoiceDocument {
  return {
    invoice: {
      id: "i1", workspace_id: "w1", client_id: "c1", number: "INV-0001", status: "sent", currency: "EUR",
      issue_date: "2026-01-01", due_date: "2026-01-31", notes: "Thanks! Zahlbar innerhalb von 30 Tagen. 支払い",
      tax_rate: 20, discount_type: "percent", discount_value: 10, subtotal_cents: 100000, discount_cents: 10000,
      tax_cents: 18000, total_cents: 108000, amount_paid_cents: 0, share_token: "x".repeat(32), public_code: 1,
      sent_at: now, paid_at: null, created_by: null, created_at: now, updated_at: now,
    },
    items: Array.from({ length: itemCount }, (_, i) => ({
      id: `item-${i}`, invoice_id: "i1", workspace_id: "w1", position: i,
      description: `Consulting — phase ${i + 1} ${"with a long description ".repeat(4)}${"x".repeat(120)}`,
      quantity: 1.5, unit_price_cents: 12345, amount_cents: 18518, created_at: now,
    })),
    client: {
      id: "c1", workspace_id: "w1", name: "Zoë Example", email: "zoe@example.com", company: "Example GmbH", phone: null,
      address: "Musterstraße 1\n12345 Berlin", portal_token: "y".repeat(32), created_by: null, created_at: now, updated_at: now,
    },
    workspace: {
      id: "w1", name: "Acme Ltd", created_by: null, logo_path: null, business_email: "billing@example.com",
      address: "1 Example Street", tax_id: "XX123", bank_details: "IBAN XX00 0000\nBIC FAKE", default_currency: "EUR",
      default_tax_rate: 20, invoice_prefix: "INV-", invoice_counter: 1, created_at: now, updated_at: now,
    },
    attachments: [],
  };
}

describe("renderInvoicePdf", () => {
  it("renders a valid PDF and paginates long invoices", async () => {
    const bytes = await renderInvoicePdf(sampleDoc(40));
    const parsed = await PDFDocument.load(bytes);
    expect(parsed.getPageCount()).toBeGreaterThan(1);
    expect(parsed.getTitle()).toBe("Invoice INV-0001");
  });

  it("survives an unreadable logo", async () => {
    const bytes = await renderInvoicePdf(sampleDoc(1), { bytes: new Uint8Array([1, 2, 3]), type: "image/png" });
    expect((await PDFDocument.load(bytes)).getPageCount()).toBe(1);
  });
});

describe("toWinAnsi", () => {
  it("keeps Latin-1 and euro, replaces the rest", () => {
    expect(toWinAnsi("Zoë — €5 支払")).toBe("Zoë — €5 ??");
  });
});
