"use client";

import { useActionState } from "react";
import { Field, FormMessage, Input } from "@/components/ui/form";
import { SubmitButton } from "@/components/ui/submit-button";
import { initialActionState } from "@/lib/action-state";
import { sendMagicLink } from "./actions";

export function LoginForm({ next }: { next?: string }) {
  const [state, formAction] = useActionState(sendMagicLink, initialActionState);

  return (
    <form action={formAction} className="space-y-4">
      <input type="hidden" name="next" value={next ?? ""} />
      <Field label="Work email" htmlFor="email" error={state.errors?.email}>
        <Input id="email" name="email" type="email" autoComplete="email" required placeholder="you@company.com" aria-describedby="email-error" />
      </Field>
      <FormMessage ok={state.ok} message={state.message} />
      <SubmitButton className="w-full" pendingText="Sending link…">
        Email me a sign-in link
      </SubmitButton>
    </form>
  );
}
