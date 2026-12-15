"use client";

import { useActionState } from "react";
import { Field, FormMessage, Input, Select, Textarea } from "@/components/ui/form";
import { SubmitButton } from "@/components/ui/submit-button";
import type { Tables } from "@/lib/database.types";
import { initialActionState, type ActionState } from "@/lib/action-state";
import { SUPPORTED_CURRENCIES } from "@/lib/money";

type FormAction = (prev: ActionState, formData: FormData) => Promise<ActionState>;

export function WorkspaceSettingsForm({ action, workspace, readOnly }: { action: FormAction; workspace: Tables<"workspaces">; readOnly: boolean }) {
  const [state, formAction] = useActionState(action, initialActionState);
  const e = state.errors ?? {};
  return (
    <form action={formAction} className="space-y-4">
      <fieldset disabled={readOnly} className="grid gap-4 sm:grid-cols-2">
        <Field label="Business name" htmlFor="name" error={e.name}>
          <Input id="name" name="name" required maxLength={80} defaultValue={workspace.name} />
        </Field>
        <Field label="Billing email" htmlFor="businessEmail" error={e.businessEmail} hint="Shown on invoices and used as reply-to">
          <Input id="businessEmail" name="businessEmail" type="email" defaultValue={workspace.business_email ?? ""} />
        </Field>
        <Field label="Business address" htmlFor="address" error={e.address} className="sm:col-span-2">
          <Textarea id="address" name="address" rows={3} maxLength={500} defaultValue={workspace.address ?? ""} />
        </Field>
        <Field label="Tax ID" htmlFor="taxId" error={e.taxId} hint="VAT, EIN, ABN…">
          <Input id="taxId" name="taxId" maxLength={64} defaultValue={workspace.tax_id ?? ""} />
        </Field>
        <Field label="Invoice number prefix" htmlFor="invoicePrefix" error={e.invoicePrefix} hint="Applies to new invoices">
          <Input id="invoicePrefix" name="invoicePrefix" maxLength={12} defaultValue={workspace.invoice_prefix} />
        </Field>
        <Field label="Default currency" htmlFor="defaultCurrency" error={e.defaultCurrency}>
          <Select id="defaultCurrency" name="defaultCurrency" defaultValue={workspace.default_currency}>
            {SUPPORTED_CURRENCIES.map((code) => (
              <option key={code}>{code}</option>
            ))}
          </Select>
        </Field>
        <Field label="Default tax rate (%)" htmlFor="defaultTaxRate" error={e.defaultTaxRate}>
          <Input id="defaultTaxRate" name="defaultTaxRate" inputMode="decimal" defaultValue={String(Number(workspace.default_tax_rate))} />
        </Field>
        <Field label="Bank details" htmlFor="bankDetails" error={e.bankDetails} hint="Printed on invoices for clients paying by transfer" className="sm:col-span-2">
          <Textarea id="bankDetails" name="bankDetails" rows={4} maxLength={1000} defaultValue={workspace.bank_details ?? ""} />
        </Field>
      </fieldset>
      <FormMessage ok={state.ok} message={state.message} />
      {readOnly ? <p className="text-sm text-slate-500">Only owners can change workspace settings.</p> : <SubmitButton>Save settings</SubmitButton>}
    </form>
  );
}

export function LogoForm({ action }: { action: FormAction }) {
  const [state, formAction] = useActionState(action, initialActionState);
  return (
    <form action={formAction} className="space-y-3">
      <Input name="logo" type="file" accept="image/png,image/jpeg" required aria-label="Logo file" className="h-auto py-1.5" />
      <p className="text-xs text-slate-500">PNG or JPEG, up to 2 MB.</p>
      <FormMessage ok={state.ok} message={state.message} />
      <SubmitButton size="sm" pendingText="Uploading…">
        Upload logo
      </SubmitButton>
    </form>
  );
}

export function ProfileForm({ action, fullName }: { action: FormAction; fullName: string }) {
  const [state, formAction] = useActionState(action, initialActionState);
  return (
    <form action={formAction} className="space-y-3">
      <Field label="Your name" htmlFor="fullName" error={state.errors?.fullName}>
        <Input id="fullName" name="fullName" maxLength={120} defaultValue={fullName} />
      </Field>
      <FormMessage ok={state.ok} message={state.message} />
      <SubmitButton size="sm">Save profile</SubmitButton>
    </form>
  );
}

export function DeleteWorkspaceForm({ action, name }: { action: FormAction; name: string }) {
  const [state, formAction] = useActionState(action, initialActionState);
  return (
    <form action={formAction} className="space-y-3">
      <p className="text-sm text-slate-600">
        Permanently deletes this workspace with all clients, invoices, payment records and files. Type <strong>{name}</strong> to confirm.
      </p>
      <Field label="Workspace name" htmlFor="confirm" error={state.errors?.confirm}>
        <Input id="confirm" name="confirm" autoComplete="off" />
      </Field>
      <FormMessage ok={state.ok} message={state.message} />
      <SubmitButton variant="danger" size="sm" pendingText="Deleting…">
        Delete workspace
      </SubmitButton>
    </form>
  );
}
