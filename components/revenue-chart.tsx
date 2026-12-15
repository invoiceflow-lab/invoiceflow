"use client";

import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

export type MonthlyPoint = { month: string; paid_cents: number; invoiced_cents: number };

// Two categorical series from the validated reference palette (slots 1 and 2).
const SERIES = {
  invoiced: { color: "#257de0", label: "Invoiced" },
  paid: { color: "#f47230", label: "Paid" },
};

function monthLabel(month: string) {
  const [year, m] = month.split("-").map(Number);
  return new Intl.DateTimeFormat("en-US", { month: "short", timeZone: "UTC" }).format(new Date(Date.UTC(year!, (m ?? 1) - 1, 1)));
}

export function RevenueChart({ data, currency }: { data: MonthlyPoint[]; currency: string }) {
  const money = new Intl.NumberFormat("en-US", { style: "currency", currency, maximumFractionDigits: 0 });
  const compact = new Intl.NumberFormat("en-US", { style: "currency", currency, notation: "compact", maximumFractionDigits: 1 });
  const rows = data.map((point) => ({
    label: monthLabel(point.month),
    month: point.month,
    invoiced: point.invoiced_cents / 100,
    paid: point.paid_cents / 100,
  }));

  return (
    <div>
      <div className="h-72 w-full" role="img" aria-label={`Invoiced and paid amounts per month, last 12 months, in ${currency}`}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={rows} margin={{ top: 8, right: 8, bottom: 0, left: 0 }} barGap={2} barCategoryGap="28%">
            <CartesianGrid vertical={false} stroke="#e5e7eb" />
            <XAxis dataKey="label" tickLine={false} axisLine={{ stroke: "#d1d5db" }} tick={{ fill: "#6b7280", fontSize: 12 }} />
            <YAxis
              tickLine={false}
              axisLine={false}
              width={64}
              tick={{ fill: "#6b7280", fontSize: 12 }}
              tickFormatter={(value: number) => compact.format(value)}
            />
            <Tooltip
              cursor={{ fill: "rgba(148, 163, 184, 0.12)" }}
              formatter={(value, name) => [money.format(Number(value)), name]}
              contentStyle={{ borderRadius: 8, border: "1px solid #e5e7eb", fontSize: 12, color: "#111827" }}
            />
            <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12, color: "#374151" }} />
            <Bar dataKey="invoiced" name={SERIES.invoiced.label} fill={SERIES.invoiced.color} radius={[4, 4, 0, 0]} maxBarSize={18} />
            <Bar dataKey="paid" name={SERIES.paid.label} fill={SERIES.paid.color} radius={[4, 4, 0, 0]} maxBarSize={18} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <details className="mt-3 text-sm">
        <summary className="cursor-pointer text-slate-500 hover:text-slate-700">View as table</summary>
        <table className="mt-2 w-full text-left">
          <thead className="text-xs uppercase text-slate-500">
            <tr>
              <th className="py-1 font-medium">Month</th>
              <th className="py-1 text-right font-medium">Invoiced</th>
              <th className="py-1 text-right font-medium">Paid</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((row) => (
              <tr key={row.month}>
                <td className="py-1">{row.month}</td>
                <td className="py-1 text-right tabular-nums">{money.format(row.invoiced)}</td>
                <td className="py-1 text-right tabular-nums">{money.format(row.paid)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  );
}
