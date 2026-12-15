"use client";

import { useActionState } from "react";
import { FormMessage } from "@/components/ui/form";
import { SubmitButton } from "@/components/ui/submit-button";
import { initialActionState } from "@/lib/action-state";
import { acceptInvitation } from "./actions";

export function AcceptInvitationForm({ token, workspaceId }: { token: string; workspaceId: string }) {
  const [state, formAction] = useActionState(acceptInvitation.bind(null, token), initialActionState);
  return (
    <form action={formAction} className="space-y-4">
      <input type="hidden" name="workspaceId" value={workspaceId} />
      <FormMessage ok={state.ok} message={state.message} />
      <SubmitButton className="w-full" pendingText="Joining…">
        Accept invitation
      </SubmitButton>
    </form>
  );
}
