"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { dbErrorMessage, toActionError, type ActionState } from "@/lib/action-result";
import { getSessionUser, requireWorkspaceRole } from "@/lib/auth";
import { sniffMime } from "@/lib/files";
import { ATTACHMENTS_BUCKET, LOGOS_BUCKET } from "@/lib/storage";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { fieldErrors, workspaceSettingsSchema } from "@/lib/validation";

export async function updateSettingsAction(workspaceId: string, _prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const { supabase } = await requireWorkspaceRole(workspaceId, "owner");
    const parsed = workspaceSettingsSchema.safeParse({
      name: formData.get("name"),
      businessEmail: formData.get("businessEmail") ?? undefined,
      address: formData.get("address") ?? undefined,
      taxId: formData.get("taxId") ?? undefined,
      bankDetails: formData.get("bankDetails") ?? undefined,
      defaultCurrency: formData.get("defaultCurrency"),
      defaultTaxRate: formData.get("defaultTaxRate"),
      invoicePrefix: formData.get("invoicePrefix") ?? "",
    });
    if (!parsed.success) return { ok: false, errors: fieldErrors(parsed.error) };
    const s = parsed.data;

    const { error } = await supabase
      .from("workspaces")
      .update({
        name: s.name,
        business_email: s.businessEmail,
        address: s.address,
        tax_id: s.taxId,
        bank_details: s.bankDetails,
        default_currency: s.defaultCurrency,
        default_tax_rate: s.defaultTaxRate,
        invoice_prefix: s.invoicePrefix,
      })
      .eq("id", workspaceId);
    if (error) return { ok: false, message: dbErrorMessage(error, "Could not save settings.") };
  } catch (error) {
    return toActionError(error);
  }
  revalidatePath(`/w/${workspaceId}`, "layout");
  return { ok: true, message: "Settings saved." };
}

const LOGO_MAX_BYTES = 2 * 1024 * 1024;

export async function uploadLogoAction(workspaceId: string, _prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const { supabase } = await requireWorkspaceRole(workspaceId, "owner");
    const file = formData.get("logo");
    if (!(file instanceof File) || file.size === 0) return { ok: false, message: "Choose an image to upload." };
    if (file.size > LOGO_MAX_BYTES) return { ok: false, message: "Logos must be 2 MB or smaller." };

    // Trust the bytes, not the browser-provided type or extension.
    const bytes = new Uint8Array(await file.arrayBuffer());
    const mime = sniffMime(bytes);
    if (mime !== "image/png" && mime !== "image/jpeg") return { ok: false, message: "Logos must be PNG or JPEG images." };

    const path = `${workspaceId}/${randomUUID()}.${mime === "image/png" ? "png" : "jpg"}`;
    const { error: uploadError } = await supabase.storage.from(LOGOS_BUCKET).upload(path, bytes, { contentType: mime, upsert: false });
    if (uploadError) return { ok: false, message: "Upload failed. Please try again." };

    const { data: previous } = await supabase.from("workspaces").select("logo_path").eq("id", workspaceId).single();
    const { error } = await supabase.from("workspaces").update({ logo_path: path }).eq("id", workspaceId);
    if (error) {
      await supabase.storage.from(LOGOS_BUCKET).remove([path]);
      return { ok: false, message: dbErrorMessage(error, "Could not save the logo.") };
    }
    if (previous?.logo_path) await supabase.storage.from(LOGOS_BUCKET).remove([previous.logo_path]);
  } catch (error) {
    return toActionError(error);
  }
  revalidatePath(`/w/${workspaceId}/settings`);
  return { ok: true, message: "Logo updated." };
}

export async function removeLogoAction(workspaceId: string): Promise<ActionState> {
  try {
    const { supabase } = await requireWorkspaceRole(workspaceId, "owner");
    const { data } = await supabase.from("workspaces").select("logo_path").eq("id", workspaceId).single();
    if (!data?.logo_path) return { ok: true };
    const { error } = await supabase.from("workspaces").update({ logo_path: null }).eq("id", workspaceId);
    if (error) return { ok: false, message: dbErrorMessage(error, "Could not remove the logo.") };
    await supabase.storage.from(LOGOS_BUCKET).remove([data.logo_path]);
  } catch (error) {
    return toActionError(error);
  }
  revalidatePath(`/w/${workspaceId}/settings`);
  return { ok: true, message: "Logo removed." };
}

export async function updateProfileAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const user = await getSessionUser();
  if (!user) return { ok: false, message: "Please sign in again." };
  const parsed = z.object({ fullName: z.string().trim().max(120) }).safeParse({ fullName: formData.get("fullName") ?? "" });
  if (!parsed.success) return { ok: false, errors: fieldErrors(parsed.error) };

  const supabase = await createClient();
  const { error } = await supabase.from("profiles").update({ full_name: parsed.data.fullName || null }).eq("id", user.id);
  if (error) return { ok: false, message: dbErrorMessage(error, "Could not save your profile.") };
  return { ok: true, message: "Profile saved." };
}

export async function deleteWorkspaceAction(workspaceId: string, _prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const { supabase, membership } = await requireWorkspaceRole(workspaceId, "owner");
    if (String(formData.get("confirm") ?? "").trim() !== membership.workspaceName) {
      return { ok: false, errors: { confirm: "Type the workspace name exactly to confirm." } };
    }

    // Collect stored files first; rows disappear with the cascade. Storage
    // cleanup uses the service role because membership is gone afterwards.
    const [{ data: attachments }, { data: workspace }] = await Promise.all([
      supabase.from("invoice_attachments").select("storage_path").eq("workspace_id", workspaceId),
      supabase.from("workspaces").select("logo_path").eq("id", workspaceId).single(),
    ]);

    const { error, count } = await supabase.from("workspaces").delete({ count: "exact" }).eq("id", workspaceId);
    if (error || !count) return { ok: false, message: dbErrorMessage(error, "Could not delete the workspace.") };

    const admin = createAdminClient();
    const paths = (attachments ?? []).map((a) => a.storage_path);
    if (paths.length > 0) await admin.storage.from(ATTACHMENTS_BUCKET).remove(paths);
    if (workspace?.logo_path) await admin.storage.from(LOGOS_BUCKET).remove([workspace.logo_path]);
  } catch (error) {
    return toActionError(error);
  }
  redirect("/app");
}
