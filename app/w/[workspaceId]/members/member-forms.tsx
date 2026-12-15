"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Field, FormMessage, Input, Select } from "@/components/ui/form";
import { SubmitButton } from "@/components/ui/submit-button";
import type { WorkspaceRole } from "@/lib/database.types";
import { initialActionState, type ActionState } from "@/lib/action-state";

type FormAction = (prev: ActionState, formData: FormData) => Promise<ActionState>;

export function InviteForm({ action }: { action: FormAction }) {
  const [state, formAction] = useActionState(action, initialActionState);
  return (
    <form action={formAction} className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-[1fr_10rem_auto] sm:items-start">
        <Field label="Email" htmlFor="invite-email" error={state.errors?.email}>
          <Input id="invite-email" name="email" type="email" required placeholder="teammate@company.com" />
        </Field>
        <Field label="Role" htmlFor="invite-role" error={state.errors?.role}>
          <Select id="invite-role" name="role" defaultValue="member">
            <option value="viewer">Viewer</option>
            <option value="member">Member</option>
            <option value="owner">Owner</option>
          </Select>
        </Field>
        <div className="sm:pt-6">
          <SubmitButton pendingText="Inviting…">Send invite</SubmitButton>
        </div>
      </div>
      <FormMessage ok={state.ok} message={state.message} />
    </form>
  );
}

export function RoleForm({ action, role }: { action: FormAction; role: WorkspaceRole }) {
  const [state, formAction, pending] = useActionState(action, initialActionState);
  return (
    <form action={formAction} className="flex items-center gap-2">
      <Select name="role" defaultValue={role} aria-label="Role" className="h-8 w-28 py-1" disabled={pending}>
        <option value="viewer">Viewer</option>
        <option value="member">Member</option>
        <option value="owner">Owner</option>
      </Select>
      <Button type="submit" size="sm" variant="secondary" disabled={pending}>
        Save
      </Button>
      {state.message ? <span className={state.ok ? "text-xs text-emerald-700" : "text-xs text-red-600"}>{state.message}</span> : null}
    </form>
  );
}
