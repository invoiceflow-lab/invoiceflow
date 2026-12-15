"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { dbErrorMessage, toActionError, type ActionState } from "@/lib/action-result";
import { requireWorkspaceRole } from "@/lib/auth";
import { invitationEmail, sendEmail } from "@/lib/email";
import { appUrl } from "@/lib/env";
import { rateLimit } from "@/lib/rate-limit";
import { generateToken, sha256Hex } from "@/lib/tokens";
import { fieldErrors, inviteSchema, roleSchema, uuidSchema } from "@/lib/validation";

export async function inviteMemberAction(workspaceId: string, _prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const { supabase, user, membership } = await requireWorkspaceRole(workspaceId, "owner");
    const parsed = inviteSchema.safeParse({ email: formData.get("email"), role: formData.get("role") });
    if (!parsed.success) return { ok: false, errors: fieldErrors(parsed.error) };
    if (!(await rateLimit("invite", `user:${user.id}`))) return { ok: false, message: "Too many invitations sent. Try again later." };

    const { data: existing } = await supabase
      .from("workspace_members")
      .select("user_id, profiles!inner(email)")
      .eq("workspace_id", workspaceId)
      .eq("profiles.email", parsed.data.email)
      .maybeSingle();
    if (existing) return { ok: false, errors: { email: "This person is already a member." } };

    // Only the hash is stored; the raw token exists in the email alone.
    const token = generateToken(32);
    const { error } = await supabase.from("workspace_invitations").insert({
      workspace_id: workspaceId,
      email: parsed.data.email,
      role: parsed.data.role,
      token_hash: sha256Hex(token),
      invited_by: user.id,
    });
    if (error) {
      if (error.code === "23505") return { ok: false, errors: { email: "There is already a pending invitation for this email." } };
      return { ok: false, message: dbErrorMessage(error, "Could not create the invitation.") };
    }

    const url = appUrl(`/invite/${token}`);
    const template = invitationEmail({ workspaceName: membership.workspaceName, inviterEmail: user.email, role: parsed.data.role, url });
    const { sent } = await sendEmail({ ...template, to: parsed.data.email });

    revalidatePath(`/w/${workspaceId}/members`);
    return {
      ok: true,
      message: sent ? `Invitation sent to ${parsed.data.email}.` : `Invitation created. Email is not configured, so share this link: ${url}`,
    };
  } catch (error) {
    return toActionError(error);
  }
}

export async function revokeInvitationAction(workspaceId: string, invitationId: string): Promise<ActionState> {
  try {
    uuidSchema.parse(invitationId);
    const { supabase } = await requireWorkspaceRole(workspaceId, "owner");
    const { error } = await supabase.from("workspace_invitations").delete().eq("id", invitationId).eq("workspace_id", workspaceId);
    if (error) return { ok: false, message: dbErrorMessage(error, "Could not revoke the invitation.") };
  } catch (error) {
    return toActionError(error);
  }
  revalidatePath(`/w/${workspaceId}/members`);
  return { ok: true };
}

export async function changeRoleAction(workspaceId: string, userId: string, _prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    uuidSchema.parse(userId);
    const role = roleSchema.parse(formData.get("role"));
    const { supabase } = await requireWorkspaceRole(workspaceId, "owner");
    const { error, count } = await supabase
      .from("workspace_members")
      .update({ role }, { count: "exact" })
      .eq("workspace_id", workspaceId)
      .eq("user_id", userId);
    if (error) return { ok: false, message: dbErrorMessage(error, "Could not change the role.") };
    if (!count) return { ok: false, message: "Member not found." };
  } catch (error) {
    return toActionError(error);
  }
  revalidatePath(`/w/${workspaceId}/members`);
  return { ok: true, message: "Role updated." };
}

export async function removeMemberAction(workspaceId: string, userId: string): Promise<ActionState> {
  let leftWorkspace = false;
  try {
    uuidSchema.parse(userId);
    // Owners can remove anyone; everyone else may only remove themselves.
    const { supabase, user } = await requireWorkspaceRole(workspaceId, "viewer");

    const { data: target } = await supabase
      .from("workspace_members")
      .select("role")
      .eq("workspace_id", workspaceId)
      .eq("user_id", userId)
      .maybeSingle();
    if (target?.role === "owner") {
      const { count: owners } = await supabase
        .from("workspace_members")
        .select("user_id", { count: "exact", head: true })
        .eq("workspace_id", workspaceId)
        .eq("role", "owner");
      if ((owners ?? 0) <= 1) return { ok: false, message: "A workspace must keep at least one owner." };
    }

    const { error, count } = await supabase
      .from("workspace_members")
      .delete({ count: "exact" })
      .eq("workspace_id", workspaceId)
      .eq("user_id", userId);
    if (error) return { ok: false, message: dbErrorMessage(error, "Could not remove the member.") };
    if (!count) return { ok: false, message: "You do not have permission to do that." };
    leftWorkspace = userId === user.id;
  } catch (error) {
    return toActionError(error);
  }
  if (leftWorkspace) redirect("/app");
  revalidatePath(`/w/${workspaceId}/members`);
  return { ok: true };
}
