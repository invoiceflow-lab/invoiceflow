"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { dbErrorMessage, toActionError, type ActionState } from "@/lib/action-result";
import { requireWorkspaceRole } from "@/lib/auth";
import { generateToken } from "@/lib/tokens";
import { clientSchema, fieldErrors, uuidSchema } from "@/lib/validation";

function readClient(formData: FormData) {
  return clientSchema.safeParse({
    name: formData.get("name"),
    email: formData.get("email") ?? undefined,
    company: formData.get("company") ?? undefined,
    phone: formData.get("phone") ?? undefined,
    address: formData.get("address") ?? undefined,
  });
}

export async function createClientAction(workspaceId: string, _prev: ActionState, formData: FormData): Promise<ActionState> {
  let clientId: string;
  try {
    const { supabase } = await requireWorkspaceRole(workspaceId, "member");
    const parsed = readClient(formData);
    if (!parsed.success) return { ok: false, errors: fieldErrors(parsed.error) };

    const { data, error } = await supabase
      .from("clients")
      .insert({ workspace_id: workspaceId, ...parsed.data })
      .select("id")
      .single();
    if (error || !data) return { ok: false, message: dbErrorMessage(error, "Could not create the client.") };
    clientId = data.id;
  } catch (error) {
    return toActionError(error);
  }
  revalidatePath(`/w/${workspaceId}/clients`);
  redirect(`/w/${workspaceId}/clients/${clientId}`);
}

export async function updateClientAction(workspaceId: string, clientId: string, _prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    uuidSchema.parse(clientId);
    const { supabase } = await requireWorkspaceRole(workspaceId, "member");
    const parsed = readClient(formData);
    if (!parsed.success) return { ok: false, errors: fieldErrors(parsed.error) };

    const { error, count } = await supabase
      .from("clients")
      .update(parsed.data, { count: "exact" })
      .eq("id", clientId)
      .eq("workspace_id", workspaceId);
    if (error) return { ok: false, message: dbErrorMessage(error, "Could not save the client.") };
    if (!count) return { ok: false, message: "Client not found." };
  } catch (error) {
    return toActionError(error);
  }
  revalidatePath(`/w/${workspaceId}/clients/${clientId}`);
  return { ok: true, message: "Client saved." };
}

// Issues a new portal token; the old link stops working immediately.
export async function resetPortalLinkAction(workspaceId: string, clientId: string): Promise<ActionState> {
  try {
    uuidSchema.parse(clientId);
    const { supabase } = await requireWorkspaceRole(workspaceId, "member");
    const { error } = await supabase
      .from("clients")
      .update({ portal_token: generateToken() })
      .eq("id", clientId)
      .eq("workspace_id", workspaceId);
    if (error) return { ok: false, message: dbErrorMessage(error, "Could not reset the link.") };
  } catch (error) {
    return toActionError(error);
  }
  revalidatePath(`/w/${workspaceId}/clients/${clientId}`);
  return { ok: true, message: "Portal link reset. The previous link no longer works." };
}

export async function deleteClientAction(workspaceId: string, clientId: string): Promise<ActionState> {
  try {
    uuidSchema.parse(clientId);
    const { supabase } = await requireWorkspaceRole(workspaceId, "owner");
    const { error, count } = await supabase
      .from("clients")
      .delete({ count: "exact" })
      .eq("id", clientId)
      .eq("workspace_id", workspaceId);
    if (error) {
      if (error.code === "23503") return { ok: false, message: "This client has invoices. Delete or reassign them first." };
      return { ok: false, message: dbErrorMessage(error, "Could not delete the client.") };
    }
    if (!count) return { ok: false, message: "Client not found." };
  } catch (error) {
    return toActionError(error);
  }
  revalidatePath(`/w/${workspaceId}/clients`);
  redirect(`/w/${workspaceId}/clients`);
}
