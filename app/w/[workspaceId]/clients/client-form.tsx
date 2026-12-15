"use client";

import { useActionState } from "react";
import { Field, FormMessage, Input, Textarea } from "@/components/ui/form";
import { SubmitButton } from "@/components/ui/submit-button";
import type { Tables } from "@/lib/database.types";
import { initialActionState, type ActionState } from "@/lib/action-state";

type Props = {
  action: (prev: ActionState, formData: FormData) => Promise<ActionState>;
  client?: Tables<"clients">;
  readOnly?: boolean;
  submitLabel: string;
};

export function ClientForm({ action, client, readOnly, submitLabel }: Props) {
  const [state, formAction] = useActionState(action, initialActionState);
  const e = state.errors ?? {};

  return (
    <form action={formAction} className="space-y-4">
      <fieldset disabled={readOnly} className="grid gap-4 sm:grid-cols-2">
        <Field label="Contact name" htmlFor="name" error={e.name}>
          <Input id="name" name="name" required maxLength={120} defaultValue={client?.name} />
        </Field>
        <Field label="Email" htmlFor="email" error={e.email} hint="Invoices are emailed here">
          <Input id="email" name="email" type="email" maxLength={254} defaultValue={client?.email ?? ""} />
        </Field>
        <Field label="Company" htmlFor="company" error={e.company}>
          <Input id="company" name="company" maxLength={120} defaultValue={client?.company ?? ""} />
        </Field>
        <Field label="Phone" htmlFor="phone" error={e.phone}>
          <Input id="phone" name="phone" maxLength={40} defaultValue={client?.phone ?? ""} />
        </Field>
        <Field label="Billing address" htmlFor="address" error={e.address} className="sm:col-span-2">
          <Textarea id="address" name="address" rows={3} maxLength={500} defaultValue={client?.address ?? ""} />
        </Field>
      </fieldset>
      <FormMessage ok={state.ok} message={state.message} />
      {readOnly ? null : <SubmitButton>{submitLabel}</SubmitButton>}
    </form>
  );
}
