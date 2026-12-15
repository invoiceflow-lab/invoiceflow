"use server";

import { redirect } from "next/navigation";
import { dbErrorMessage, type ActionState } from "@/lib/action-result";
import { getSessionUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { fieldErrors, workspaceNameSchema } from "@/lib/validation";

export async function createWorkspace(_prev: ActionState, formData: FormData): Promise<ActionState> {
  if (!(await getSessionUser())) return { ok: false, message: "Please sign in again." };

  const parsed = workspaceNameSchema.safeParse({ name: formData.get("name") });
  if (!parsed.success) return { ok: false, errors: fieldErrors(parsed.error) };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("create_workspace", { p_name: parsed.data.name });
  if (error || !data) return { ok: false, message: dbErrorMessage(error, "Could not create the workspace.") };

  redirect(`/w/${data}`);
}
