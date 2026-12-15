// Money helpers. Amounts are integer minor units (cents). The database is the
// source of truth for totals; this mirrors its arithmetic exactly (BigInt,
// round half away from zero) so form previews match what gets stored.

export const SUPPORTED_CURRENCIES = [
  "USD", "EUR", "GBP", "CAD", "AUD", "NZD", "CHF", "SEK", "NOK", "DKK", "SGD", "INR", "ZAR", "MXN", "BRL",
] as const;
export type Currency = (typeof SUPPORTED_CURRENCIES)[number];

export type LineInput = { quantity: number; unitPriceCents: number };
export type DiscountInput = { type: "percent" | "fixed"; value: number };

export type Totals = {
  subtotalCents: number;
  discountCents: number;
  taxCents: number;
  totalCents: number;
};

// Rounds numerator / denominator to the nearest integer, halves away from zero.
// Inputs are non-negative in practice; the sign handling is for completeness.
function divRound(numerator: bigint, denominator: bigint): bigint {
  const negative = numerator < 0n !== denominator < 0n;
  const n = numerator < 0n ? -numerator : numerator;
  const d = denominator < 0n ? -denominator : denominator;
  const q = (n * 2n + d) / (2n * d);
  return negative ? -q : q;
}

// Values with at most two decimals (quantities, percentages) as hundredths.
function toHundredths(value: number): bigint {
  return BigInt(Math.round(value * 100));
}

export function lineAmountCents(line: LineInput): number {
  return Number(divRound(toHundredths(line.quantity) * BigInt(Math.trunc(line.unitPriceCents)), 100n));
}

export function computeTotals(lines: LineInput[], taxRate: number, discount: DiscountInput): Totals {
  const subtotal = lines.reduce((sum, line) => sum + BigInt(lineAmountCents(line)), 0n);

  let discountCents: bigint;
  if (discount.type === "percent") {
    discountCents = divRound(subtotal * toHundredths(discount.value), 10000n);
  } else {
    const fixed = BigInt(Math.trunc(discount.value));
    discountCents = fixed < subtotal ? fixed : subtotal;
  }

  const taxable = subtotal - discountCents;
  const taxCents = divRound(taxable * toHundredths(taxRate), 10000n);

  return {
    subtotalCents: Number(subtotal),
    discountCents: Number(discountCents),
    taxCents: Number(taxCents),
    totalCents: Number(taxable + taxCents),
  };
}

// "1,234.5" -> 123450. Returns null for anything that is not a plain amount.
export function parseAmountToCents(input: string): number | null {
  const cleaned = input.replace(/[,\s]/g, "");
  const match = /^(\d{1,9})(?:\.(\d{1,2}))?$/.exec(cleaned);
  if (!match) return null;
  const whole = Number(match[1]);
  const fraction = Number((match[2] ?? "").padEnd(2, "0"));
  return whole * 100 + fraction;
}

export function centsToInput(cents: number): string {
  return (cents / 100).toFixed(2);
}

export function formatMoney(cents: number, currency: string, locale = "en-US"): string {
  return new Intl.NumberFormat(locale, { style: "currency", currency }).format(cents / 100);
}
