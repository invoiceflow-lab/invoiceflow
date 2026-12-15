import { describe, expect, it } from "vitest";
import { computeTotals, formatMoney, lineAmountCents, parseAmountToCents } from "@/lib/money";

describe("lineAmountCents", () => {
  it("rounds half away from zero like Postgres", () => {
    expect(lineAmountCents({ quantity: 1.5, unitPriceCents: 333 })).toBe(500); // 499.5
    expect(lineAmountCents({ quantity: 2, unitPriceCents: 1050 })).toBe(2100);
  });

  it("avoids floating point drift", () => {
    expect(lineAmountCents({ quantity: 1.15, unitPriceCents: 100 })).toBe(115);
    expect(lineAmountCents({ quantity: 0.29, unitPriceCents: 100 })).toBe(29);
  });

  it("handles very large amounts exactly", () => {
    expect(lineAmountCents({ quantity: 1_000_000, unitPriceCents: 100_000_000_000 })).toBe(100_000_000_000_000_000);
  });
});

describe("computeTotals", () => {
  it("matches the database for percent discount then tax", () => {
    // Same case as the SQL test: subtotal 2600, 10% discount, 10% tax.
    const totals = computeTotals(
      [
        { quantity: 2, unitPriceCents: 1050 },
        { quantity: 1.5, unitPriceCents: 333 },
      ],
      10,
      { type: "percent", value: 10 },
    );
    expect(totals).toEqual({ subtotalCents: 2600, discountCents: 260, taxCents: 234, totalCents: 2574 });
  });

  it("caps fixed discounts at the subtotal", () => {
    const totals = computeTotals([{ quantity: 1, unitPriceCents: 1000 }], 20, { type: "fixed", value: 5000 });
    expect(totals).toEqual({ subtotalCents: 1000, discountCents: 1000, taxCents: 0, totalCents: 0 });
  });

  it("supports fractional tax rates", () => {
    const totals = computeTotals([{ quantity: 1, unitPriceCents: 430000 }], 8.5, { type: "fixed", value: 0 });
    expect(totals.taxCents).toBe(36550);
    expect(totals.totalCents).toBe(466550);
  });
});

describe("parseAmountToCents", () => {
  it.each([
    ["120", 12000],
    ["120.5", 12050],
    ["1,234.56", 123456],
    [" 0.01 ", 1],
  ])("parses %s", (input, expected) => {
    expect(parseAmountToCents(input)).toBe(expected);
  });

  it.each(["", "-5", "1.234", "abc", "1e5", "12.3.4"])("rejects %s", (input) => {
    expect(parseAmountToCents(input)).toBeNull();
  });
});

describe("formatMoney", () => {
  it("formats minor units", () => {
    expect(formatMoney(123456, "USD")).toBe("$1,234.56");
  });
});
