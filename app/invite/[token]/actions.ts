"use server";

import { redirect } from "next/navigation";
import { dbErrorMessage, type ActionState } from "@/lib/action-result";
import { getSessionUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { isWellFormedToken } from "@/lib/tokens";
import { uuidSchema } from "@/lib/validation";

export async function acceptInvitation(token: string, _prev: ActionState, formData: FormData): Promise<ActionState> {
  if (!(await getSessionUser())) return { ok: false, message: "Please sign in again." };
  if (!isWellFormedToken(token)) return { ok: false, message: "This invitation link is not valid." };

  const workspaceId = String(formData.get("workspaceId") ?? "");
  if (!uuidSchema.safeParse(workspaceId).success) return { ok: false, message: "This invitation link is not valid." };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("join_workspace", { p_token: token, p_workspace_id: workspaceId });
  if (error || !data) {
    if (error?.code === "42501") return { ok: false, message: error.message };
    return { ok: false, message: dbErrorMessage(error, "Could not accept the invitation.") };
  }
  redirect(`/w/${data}`);
}
