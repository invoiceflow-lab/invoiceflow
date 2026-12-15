"use client";

import { useActionState } from "react";
import { Field, FormMessage, Input } from "@/components/ui/form";
import { SubmitButton } from "@/components/ui/submit-button";
import { initialActionState } from "@/lib/action-state";
import { createWorkspace } from "./actions";

export function CreateWorkspaceForm() {
  const [state, formAction] = useActionState(createWorkspace, initialActionState);
  return (
    <form action={formAction} className="space-y-4">
      <Field label="Business or team name" htmlFor="name" error={state.errors?.name}>
        <Input id="name" name="name" required maxLength={80} placeholder="Acme Studio" />
      </Field>
      <FormMessage ok={state.ok} message={state.message} />
      <SubmitButton className="w-full" pendingText="Creating…">
        Create workspace
      </SubmitButton>
    </form>
  );
}
