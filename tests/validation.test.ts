import { describe, expect, it } from "vitest";
import { invoiceSchema } from "@/lib/validation";

const base = {
  clientId: "c0000000-0000-4000-8000-000000000001",
  currency: "USD",
  issueDate: "2026-01-01",
  dueDate: "2026-01-31",
  taxRate: "8.5",
  discountType: "fixed",
  discountValue: "10.00",
  items: [{ description: "Design work", quantity: "2", unitPrice: "150.00" }],
};

describe("invoiceSchema", () => {
  it("converts amounts to cents", () => {
    const result = invoiceSchema.parse(base);
    expect(result.discountValue).toBe(1000);
    expect(result.items[0]).toEqual({ description: "Design work", quantity: 2, unitPrice: 15000 });
    expect(result.notes).toBeNull();
  });

  it("rejects a due date before the issue date", () => {
    const result = invoiceSchema.safeParse({ ...base, dueDate: "2025-12-31" });
    expect(result.success).toBe(false);
  });

  it("rejects unsupported currencies and bad prices", () => {
    expect(invoiceSchema.safeParse({ ...base, currency: "XYZ" }).success).toBe(false);
    expect(invoiceSchema.safeParse({ ...base, items: [{ description: "x", quantity: "1", unitPrice: "-5" }] }).success).toBe(false);
    expect(invoiceSchema.safeParse({ ...base, items: [{ description: "x", quantity: "1.234", unitPrice: "5" }] }).success).toBe(false);
  });

  it("limits percent discounts to 100", () => {
    expect(invoiceSchema.safeParse({ ...base, discountType: "percent", discountValue: "150" }).success).toBe(false);
    expect(invoiceSchema.parse({ ...base, discountType: "percent", discountValue: "12.5" }).discountValue).toBe(12.5);
  });

  it("requires at least one line item", () => {
    expect(invoiceSchema.safeParse({ ...base, items: [] }).success).toBe(false);
  });
});
