"use client";

import { useActionState, useMemo, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FormMessage, Input, Label, Select, Textarea } from "@/components/ui/form";
import { SubmitButton } from "@/components/ui/submit-button";
import { initialActionState, type ActionState } from "@/lib/action-state";
import { computeTotals, formatMoney, lineAmountCents, parseAmountToCents, SUPPORTED_CURRENCIES } from "@/lib/money";
import { describeLineItemAction } from "./actions";

export type InvoiceFormValues = {
  clientId: string;
  currency: string;
  issueDate: string;
  dueDate: string;
  notes: string;
  taxRate: string;
  discountType: "percent" | "fixed";
  discountValue: string;
  items: { key: string; description: string; quantity: string; unitPrice: string }[];
};

type Props = {
  workspaceId: string;
  clients: { id: string; name: string; company: string | null }[];
  initial: InvoiceFormValues;
  action: (prev: ActionState, formData: FormData) => Promise<ActionState>;
  submitLabel: string;
  aiEnabled: boolean;
};

let keySeed = 0;
const newKey = () => `item-${Date.now()}-${keySeed++}`;

export function InvoiceForm({ workspaceId, clients, initial, action, submitLabel, aiEnabled }: Props) {
  const [state, formAction] = useActionState(action, initialActionState);
  const [values, setValues] = useState(initial);
  const errors = state.errors ?? {};

  const set = <K extends keyof InvoiceFormValues>(key: K, value: InvoiceFormValues[K]) => setValues((v) => ({ ...v, [key]: value }));
  const setItem = (index: number, patch: Partial<InvoiceFormValues["items"][number]>) =>
    setValues((v) => ({ ...v, items: v.items.map((item, i) => (i === index ? { ...item, ...patch } : item)) }));

  // Live preview using the same arithmetic as the database.
  const totals = useMemo(() => {
    const lines = values.items.map((item) => ({
      quantity: Number(item.quantity) > 0 ? Number(item.quantity) : 0,
      unitPriceCents: parseAmountToCents(item.unitPrice) ?? 0,
    }));
    const discountValue =
      values.discountType === "percent" ? Math.min(Math.max(Number(values.discountValue) || 0, 0), 100) : (parseAmountToCents(values.discountValue || "0") ?? 0);
    const taxRate = Math.min(Math.max(Number(values.taxRate) || 0, 0), 100);
    return { lines, ...computeTotals(lines, taxRate, { type: values.discountType, value: discountValue }) };
  }, [values]);

  const serializedItems = JSON.stringify(values.items.map(({ description, quantity, unitPrice }) => ({ description, quantity, unitPrice })));
  const money = (cents: number) => formatMoney(cents, values.currency);

  return (
    <form action={formAction} className="space-y-6">
      <input type="hidden" name="items" value={serializedItems} />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Field label="Client" htmlFor="clientId" error={errors.clientId} className="sm:col-span-2">
          <Select id="clientId" name="clientId" required value={values.clientId} onChange={(e) => set("clientId", e.target.value)}>
            <option value="" disabled>
              Select a client
            </option>
            {clients.map((client) => (
              <option key={client.id} value={client.id}>
                {client.name}
                {client.company ? ` (${client.company})` : ""}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Currency" htmlFor="currency" error={errors.currency}>
          <Select id="currency" name="currency" value={values.currency} onChange={(e) => set("currency", e.target.value)}>
            {SUPPORTED_CURRENCIES.map((code) => (
              <option key={code} value={code}>
                {code}
              </option>
            ))}
          </Select>
        </Field>
        <div />
        <Field label="Issue date" htmlFor="issueDate" error={errors.issueDate}>
          <Input id="issueDate" name="issueDate" type="date" required value={values.issueDate} onChange={(e) => set("issueDate", e.target.value)} />
        </Field>
        <Field label="Due date" htmlFor="dueDate" error={errors.dueDate}>
          <Input id="dueDate" name="dueDate" type="date" required value={values.dueDate} onChange={(e) => set("dueDate", e.target.value)} />
        </Field>
      </div>

      <div>
        <div className="mb-2 flex items-center justify-between">
          <Label className="mb-0">Line items</Label>
          <FieldError message={errors.items} />
        </div>
        <div className="space-y-3">
          {values.items.map((item, index) => (
            <LineItemRow
              key={item.key}
              index={index}
              item={item}
              amount={money(lineAmountCents(totals.lines[index] ?? { quantity: 0, unitPriceCents: 0 }))}
              errors={errors}
              canRemove={values.items.length > 1}
              workspaceId={workspaceId}
              aiEnabled={aiEnabled}
              onChange={(patch) => setItem(index, patch)}
              onRemove={() => setValues((v) => ({ ...v, items: v.items.filter((_, i) => i !== index) }))}
            />
          ))}
        </div>
        <Button
          variant="secondary"
          size="sm"
          className="mt-3"
          disabled={values.items.length >= 100}
          onClick={() => setValues((v) => ({ ...v, items: [...v.items, { key: newKey(), description: "", quantity: "1", unitPrice: "" }] }))}
        >
          + Add line item
        </Button>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <Field label="Tax rate (%)" htmlFor="taxRate" error={errors.taxRate}>
              <Input id="taxRate" name="taxRate" inputMode="decimal" value={values.taxRate} onChange={(e) => set("taxRate", e.target.value)} />
            </Field>
            <div>
              <Label htmlFor="discountValue">Discount</Label>
              <div className="flex gap-2">
                <Select
                  aria-label="Discount type"
                  name="discountType"
                  className="w-24"
                  value={values.discountType}
                  onChange={(e) => set("discountType", e.target.value as "percent" | "fixed")}
                >
                  <option value="fixed">{values.currency}</option>
                  <option value="percent">%</option>
                </Select>
                <Input id="discountValue" name="discountValue" inputMode="decimal" value={values.discountValue} onChange={(e) => set("discountValue", e.target.value)} />
              </div>
              <FieldError message={errors.discountValue} />
            </div>
          </div>
          <Field label="Notes" htmlFor="notes" error={errors.notes} hint="Shown on the invoice and PDF">
            <Textarea id="notes" name="notes" rows={4} maxLength={2000} value={values.notes} onChange={(e) => set("notes", e.target.value)} />
          </Field>
        </div>

        <dl className="space-y-2 self-start rounded-xl bg-slate-50 p-5 text-sm ring-1 ring-slate-200">
          <div className="flex justify-between">
            <dt className="text-slate-500">Subtotal</dt>
            <dd className="tabular-nums">{money(totals.subtotalCents)}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-slate-500">Discount</dt>
            <dd className="tabular-nums">-{money(totals.discountCents)}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-slate-500">Tax</dt>
            <dd className="tabular-nums">{money(totals.taxCents)}</dd>
          </div>
          <div className="flex justify-between border-t border-slate-200 pt-2 text-base font-semibold">
            <dt>Total</dt>
            <dd className="tabular-nums">{money(totals.totalCents)}</dd>
          </div>
        </dl>
      </div>

      <FormMessage ok={state.ok} message={state.message} />
      <div className="flex gap-3">
        <SubmitButton>{submitLabel}</SubmitButton>
      </div>
    </form>
  );
}

function LineItemRow({
  index,
  item,
  amount,
  errors,
  canRemove,
  workspaceId,
  aiEnabled,
  onChange,
  onRemove,
}: {
  index: number;
  item: InvoiceFormValues["items"][number];
  amount: string;
  errors: Record<string, string>;
  canRemove: boolean;
  workspaceId: string;
  aiEnabled: boolean;
  onChange: (patch: Partial<InvoiceFormValues["items"][number]>) => void;
  onRemove: () => void;
}) {
  const [aiPending, startAi] = useTransition();
  const [aiError, setAiError] = useState<string | null>(null);
  const prefix = `items.${index}`;

  return (
    <div className="grid gap-3 rounded-xl bg-white p-4 ring-1 ring-slate-200 sm:grid-cols-12">
      <div className="sm:col-span-6">
        <Label htmlFor={`${prefix}.description`} className="sr-only sm:not-sr-only">
          Description
        </Label>
        <Textarea
          id={`${prefix}.description`}
          rows={2}
          maxLength={500}
          placeholder="e.g. Website redesign"
          value={item.description}
          onChange={(e) => onChange({ description: e.target.value })}
        />
        <FieldError message={errors[`${prefix}.description`]} />
        {aiEnabled ? (
          <div className="mt-1 flex items-center gap-2">
            <button
              type="button"
              className="text-xs font-medium text-brand-700 hover:underline disabled:opacity-50"
              disabled={aiPending}
              onClick={() => {
                setAiError(null);
                startAi(async () => {
                  const result = await describeLineItemAction({ workspaceId, item: item.description });
                  if (result.ok) onChange({ description: result.text });
                  else setAiError(result.message);
                });
              }}
            >
              {aiPending ? "Writing…" : "✨ Write description"}
            </button>
            {aiError ? <span className="text-xs text-red-600">{aiError}</span> : null}
          </div>
        ) : null}
      </div>
      <div className="sm:col-span-2">
        <Label htmlFor={`${prefix}.quantity`}>Qty</Label>
        <Input id={`${prefix}.quantity`} inputMode="decimal" value={item.quantity} onChange={(e) => onChange({ quantity: e.target.value })} />
        <FieldError message={errors[`${prefix}.quantity`]} />
      </div>
      <div className="sm:col-span-2">
        <Label htmlFor={`${prefix}.unitPrice`}>Unit price</Label>
        <Input id={`${prefix}.unitPrice`} inputMode="decimal" placeholder="0.00" value={item.unitPrice} onChange={(e) => onChange({ unitPrice: e.target.value })} />
        <FieldError message={errors[`${prefix}.unitPrice`]} />
      </div>
      <div className="flex items-end justify-between gap-2 sm:col-span-2 sm:flex-col sm:items-end">
        <span className="text-sm font-medium tabular-nums">{amount}</span>
        {canRemove ? (
          <button type="button" onClick={onRemove} className="text-xs text-slate-500 hover:text-red-600" aria-label={`Remove line item ${index + 1}`}>
            Remove
          </button>
        ) : null}
      </div>
    </div>
  );
}
