"use client";

import { useActionState } from "react";
import { Field, FormMessage, Textarea } from "@/components/ui/form";
import { SubmitButton } from "@/components/ui/submit-button";
import { initialActionState, type ActionState } from "@/lib/action-state";

type FormAction = (prev: ActionState, formData: FormData) => Promise<ActionState>;

export function NotesForm({ action, notes }: { action: FormAction; notes: string }) {
  const [state, formAction] = useActionState(action, initialActionState);
  return (
    <form action={formAction} className="space-y-3 p-5">
      <Field label="Notes" htmlFor="invoice-notes" error={state.errors?.notes}>
        <Textarea id="invoice-notes" name="notes" rows={4} maxLength={2000} defaultValue={notes} />
      </Field>
      <FormMessage ok={state.ok} message={state.message} />
      <SubmitButton size="sm">Save note</SubmitButton>
    </form>
  );
}
