"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Field, FormMessage, Input } from "@/components/ui/form";
import { initialActionState } from "@/lib/action-state";
import { addPlatformAdminAction } from "./actions";

export function AddAdminForm() {
  const [state, formAction] = useActionState(addPlatformAdminAction, initialActionState);
  return (
    <form action={formAction} className="space-y-3 p-5">
      <Field label="Email" htmlFor="admin-email" error={state.errors?.email}>
        <Input id="admin-email" name="email" type="email" required placeholder="person@company.com" />
      </Field>
      <FormMessage ok={state.ok} message={state.message} />
      <Button type="submit" size="sm" variant="secondary">
        Grant admin access
      </Button>
    </form>
  );
}
