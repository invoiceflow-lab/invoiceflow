"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { dbErrorMessage, toActionError, type ActionState } from "@/lib/action-result";
import { AiUnavailableError, writeLineItemDescription } from "@/lib/ai";
import { requireWorkspaceRole } from "@/lib/auth";
import { invoiceSentEmail, sendEmail } from "@/lib/email";
import { appUrl } from "@/lib/env";
import { sanitizeFileName, sniffMime } from "@/lib/files";
import { formatDate } from "@/lib/invoices";
import { formatMoney } from "@/lib/money";
import { rateLimit } from "@/lib/rate-limit";
import { ATTACHMENTS_BUCKET } from "@/lib/storage";
import { createAdminClient } from "@/lib/supabase/admin";
import { generateToken } from "@/lib/tokens";
import { aiDescribeSchema, attachmentRequestSchema, fieldErrors, invoiceSchema, uuidSchema } from "@/lib/validation";

const invoicePath = (workspaceId: string, invoiceId: string) => `/w/${workspaceId}/invoices/${invoiceId}`;

const noteSchema = z.object({ notes: z.string().trim().max(2000) });

// Quick inline note edit from the invoice detail screen.
export async function updateInvoiceNotesAction(
  workspaceId: string,
  invoiceId: string,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    uuidSchema.parse(invoiceId);
    await requireWorkspaceRole(workspaceId, "viewer");
    const parsed = noteSchema.safeParse({ notes: formData.get("notes") ?? "" });
    if (!parsed.success) return { ok: false, errors: fieldErrors(parsed.error) };

    const admin = createAdminClient();
    const { error, count } = await admin
      .from("invoices")
      .update({ notes: parsed.data.notes || null }, { count: "exact" })
      .eq("id", invoiceId)
      .eq("workspace_id", workspaceId);
    if (error) return { ok: false, message: dbErrorMessage(error, "Could not save the note.") };
    if (!count) return { ok: false, message: "Invoice not found." };
  } catch (error) {
    return toActionError(error);
  }
  revalidatePath(invoicePath(workspaceId, invoiceId));
  return { ok: true, message: "Note saved." };
}

// ---------------------------------------------------------------------------
// Create / update
// ---------------------------------------------------------------------------
export async function saveInvoiceAction(
  workspaceId: string,
  invoiceId: string | null,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  let savedId: string;
  try {
    if (invoiceId) uuidSchema.parse(invoiceId);
    const { supabase } = await requireWorkspaceRole(workspaceId, "member");

    let items: unknown;
    try {
      items = JSON.parse(String(formData.get("items") ?? "[]"));
    } catch {
      return { ok: false, message: "Line items could not be read." };
    }

    const parsed = invoiceSchema.safeParse({
      clientId: formData.get("clientId"),
      currency: formData.get("currency"),
      issueDate: formData.get("issueDate"),
      dueDate: formData.get("dueDate"),
      notes: formData.get("notes") ?? undefined,
      taxRate: formData.get("taxRate"),
      discountType: formData.get("discountType"),
      discountValue: formData.get("discountValue") ?? "0",
      items,
    });
    if (!parsed.success) {
      return { ok: false, message: "Please fix the highlighted fields.", errors: fieldErrors(parsed.error) };
    }
    const input = parsed.data;

    const { data, error } = await supabase.rpc("save_invoice", {
      p_workspace_id: workspaceId,
      p_invoice_id: invoiceId,
      p_client_id: input.clientId,
      p_currency: input.currency,
      p_issue_date: input.issueDate,
      p_due_date: input.dueDate,
      p_notes: input.notes,
      p_tax_rate: input.taxRate,
      p_discount_type: input.discountType,
      p_discount_value: input.discountValue,
      p_items: input.items.map((item) => ({
        description: item.description,
        quantity: item.quantity,
        unit_price_cents: item.unitPrice,
      })),
    });
    if (error || !data) return { ok: false, message: dbErrorMessage(error, "Could not save the invoice.") };
    savedId = data;
  } catch (error) {
    return toActionError(error);
  }

  revalidatePath(`/w/${workspaceId}/invoices`);
  redirect(invoicePath(workspaceId, savedId));
}

// ---------------------------------------------------------------------------
// Status changes
// ---------------------------------------------------------------------------
export async function sendInvoiceAction(workspaceId: string, invoiceId: string): Promise<ActionState> {
  try {
    uuidSchema.parse(invoiceId);
    const { supabase, user } = await requireWorkspaceRole(workspaceId, "member");
    if (!(await rateLimit("sendInvoice", `user:${user.id}`))) {
      return { ok: false, message: "You are sending invoices too quickly. Try again later." };
    }

    const { data: invoice } = await supabase
      .from("invoices")
      .select("id, number, status, total_cents, currency, due_date, share_token, clients(name, email), workspaces(name, business_email)")
      .eq("id", invoiceId)
      .eq("workspace_id", workspaceId)
      .maybeSingle();
    if (!invoice) return { ok: false, message: "Invoice not found." };
    if (invoice.status !== "draft" && invoice.status !== "sent" && invoice.status !== "overdue") {
      return { ok: false, message: "Paid invoices can not be sent again." };
    }
    if (invoice.total_cents <= 0) return { ok: false, message: "Add at least one priced line item before sending." };

    if (invoice.status === "draft") {
      const { error } = await supabase.from("invoices").update({ status: "sent" }).eq("id", invoiceId).eq("workspace_id", workspaceId);
      if (error) return { ok: false, message: dbErrorMessage(error, "Could not send the invoice.") };
    }

    const clientEmail = invoice.clients?.email;
    let emailed = false;
    if (clientEmail && invoice.workspaces) {
      const template = invoiceSentEmail({
        workspaceName: invoice.workspaces.name,
        clientName: invoice.clients?.name ?? "there",
        invoiceNumber: invoice.number,
        amount: formatMoney(invoice.total_cents, invoice.currency),
        dueDate: formatDate(invoice.due_date),
        url: appUrl(`/i/${invoice.share_token}`),
      });
      const result = await sendEmail({ ...template, to: clientEmail, replyTo: invoice.workspaces.business_email ?? undefined });
      emailed = result.sent;
    }

    revalidatePath(invoicePath(workspaceId, invoiceId));
    if (!clientEmail) return { ok: true, message: "Marked as sent. This client has no email, so share the link manually." };
    return { ok: true, message: emailed ? `Emailed to ${clientEmail}.` : "Marked as sent. Email delivery is not configured, so share the link manually." };
  } catch (error) {
    return toActionError(error);
  }
}

const manualStatusSchema = z.enum(["paid", "draft"]);

export async function setInvoiceStatusAction(workspaceId: string, invoiceId: string, status: "paid" | "draft"): Promise<ActionState> {
  try {
    uuidSchema.parse(invoiceId);
    const next = manualStatusSchema.parse(status);
    const { supabase } = await requireWorkspaceRole(workspaceId, "member");
    const { error, count } = await supabase
      .from("invoices")
      .update({ status: next }, { count: "exact" })
      .eq("id", invoiceId)
      .eq("workspace_id", workspaceId);
    if (error) return { ok: false, message: dbErrorMessage(error, "Could not update the invoice.") };
    if (!count) return { ok: false, message: "Invoice not found." };
  } catch (error) {
    return toActionError(error);
  }
  revalidatePath(invoicePath(workspaceId, invoiceId));
  return { ok: true, message: status === "paid" ? "Marked as paid." : "Moved back to draft." };
}

export async function deleteInvoiceAction(workspaceId: string, invoiceId: string): Promise<ActionState> {
  try {
    uuidSchema.parse(invoiceId);
    const { supabase } = await requireWorkspaceRole(workspaceId, "member");

    const { data: attachments } = await supabase
      .from("invoice_attachments")
      .select("storage_path")
      .eq("invoice_id", invoiceId)
      .eq("workspace_id", workspaceId);

    const { error, count } = await supabase
      .from("invoices")
      .delete({ count: "exact" })
      .eq("id", invoiceId)
      .eq("workspace_id", workspaceId);
    if (error) return { ok: false, message: dbErrorMessage(error, "Could not delete the invoice.") };
    if (!count) {
      return { ok: false, message: "This invoice can not be deleted. Only owners can delete sent invoices, and paid invoices are kept." };
    }

    if (attachments && attachments.length > 0) {
      await supabase.storage.from(ATTACHMENTS_BUCKET).remove(attachments.map((a) => a.storage_path));
    }
  } catch (error) {
    return toActionError(error);
  }
  revalidatePath(`/w/${workspaceId}/invoices`);
  redirect(`/w/${workspaceId}/invoices`);
}

export async function resetShareLinkAction(workspaceId: string, invoiceId: string): Promise<ActionState> {
  try {
    uuidSchema.parse(invoiceId);
    const { supabase } = await requireWorkspaceRole(workspaceId, "member");
    const { error } = await supabase
      .from("invoices")
      .update({ share_token: generateToken() })
      .eq("id", invoiceId)
      .eq("workspace_id", workspaceId);
    if (error) return { ok: false, message: dbErrorMessage(error, "Could not reset the link.") };
  } catch (error) {
    return toActionError(error);
  }
  revalidatePath(invoicePath(workspaceId, invoiceId));
  return { ok: true, message: "Share link reset. The previous link no longer works." };
}

// ---------------------------------------------------------------------------
// Attachments: the browser uploads straight to Storage with a one-time signed
// URL (keeps large files off the serverless function), then we verify the
// stored object before recording it.
// ---------------------------------------------------------------------------
export type UploadTicket = { ok: true; path: string; token: string } | { ok: false; message: string };

export async function createAttachmentUploadAction(
  workspaceId: string,
  invoiceId: string,
  file: { fileName: string; contentType: string; size: number },
): Promise<UploadTicket> {
  try {
    uuidSchema.parse(invoiceId);
    const { supabase, user } = await requireWorkspaceRole(workspaceId, "member");
    const parsed = attachmentRequestSchema.safeParse(file);
    if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Unsupported file." };
    if (!(await rateLimit("upload", `user:${user.id}`))) return { ok: false, message: "Upload limit reached. Try again later." };

    const { data: invoice } = await supabase.from("invoices").select("id").eq("id", invoiceId).eq("workspace_id", workspaceId).maybeSingle();
    if (!invoice) return { ok: false, message: "Invoice not found." };

    const path = `${workspaceId}/${invoiceId}/${randomUUID()}-${sanitizeFileName(parsed.data.fileName)}`;
    // Created with the user's client so Storage RLS checks the path too.
    const { data, error } = await supabase.storage.from(ATTACHMENTS_BUCKET).createSignedUploadUrl(path);
    if (error || !data) return { ok: false, message: "Could not start the upload." };
    return { ok: true, path, token: data.token };
  } catch (error) {
    const result = toActionError(error);
    return { ok: false, message: result.message ?? "Could not start the upload." };
  }
}

export async function confirmAttachmentAction(
  workspaceId: string,
  invoiceId: string,
  upload: { path: string; fileName: string },
): Promise<ActionState> {
  try {
    uuidSchema.parse(invoiceId);
    const { supabase, user } = await requireWorkspaceRole(workspaceId, "member");
    const prefix = `${workspaceId}/${invoiceId}/`;
    if (!upload.path.startsWith(prefix) || upload.path.includes("..")) return { ok: false, message: "Invalid upload." };

    // Read the stored object and check what it really is.
    const admin = createAdminClient();
    const { data: blob, error: downloadError } = await admin.storage.from(ATTACHMENTS_BUCKET).download(upload.path);
    if (downloadError || !blob) return { ok: false, message: "Upload not found. Please try again." };

    const bytes = new Uint8Array(await blob.slice(0, 16).arrayBuffer());
    const mime = sniffMime(bytes);
    if (!mime || blob.size > 10 * 1024 * 1024) {
      await admin.storage.from(ATTACHMENTS_BUCKET).remove([upload.path]);
      return { ok: false, message: "Only PDF, PNG, JPEG or WebP files up to 10 MB are allowed." };
    }

    const { error } = await supabase.from("invoice_attachments").insert({
      invoice_id: invoiceId,
      workspace_id: workspaceId,
      storage_path: upload.path,
      file_name: sanitizeFileName(upload.fileName),
      content_type: mime,
      size_bytes: blob.size,
      uploaded_by: user.id,
    });
    if (error) {
      await admin.storage.from(ATTACHMENTS_BUCKET).remove([upload.path]);
      return { ok: false, message: dbErrorMessage(error, "Could not save the attachment.") };
    }
  } catch (error) {
    return toActionError(error);
  }
  revalidatePath(invoicePath(workspaceId, invoiceId));
  return { ok: true, message: "Attachment uploaded." };
}

export async function deleteAttachmentAction(workspaceId: string, invoiceId: string, attachmentId: string): Promise<ActionState> {
  try {
    uuidSchema.parse(invoiceId);
    uuidSchema.parse(attachmentId);
    const { supabase } = await requireWorkspaceRole(workspaceId, "member");
    const { data: attachment, error } = await supabase
      .from("invoice_attachments")
      .delete()
      .eq("id", attachmentId)
      .eq("invoice_id", invoiceId)
      .eq("workspace_id", workspaceId)
      .select("storage_path")
      .maybeSingle();
    if (error) return { ok: false, message: dbErrorMessage(error, "Could not delete the attachment.") };
    if (!attachment) return { ok: false, message: "Attachment not found." };
    await supabase.storage.from(ATTACHMENTS_BUCKET).remove([attachment.storage_path]);
  } catch (error) {
    return toActionError(error);
  }
  revalidatePath(invoicePath(workspaceId, invoiceId));
  return { ok: true };
}

// ---------------------------------------------------------------------------
// AI helper
// ---------------------------------------------------------------------------
export async function describeLineItemAction(input: { workspaceId: string; item: string; context?: string }): Promise<{ ok: true; text: string } | { ok: false; message: string }> {
  const parsed = aiDescribeSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Invalid request." };
  try {
    const { user } = await requireWorkspaceRole(parsed.data.workspaceId, "member");
    if (!(await rateLimit("ai", `user:${user.id}`))) {
      return { ok: false, message: "You've reached the hourly limit for AI descriptions." };
    }
    const text = await writeLineItemDescription(parsed.data.item, parsed.data.context);
    return { ok: true, text };
  } catch (error) {
    if (error instanceof AiUnavailableError) return { ok: false, message: error.message };
    const result = toActionError(error);
    return { ok: false, message: result.message ?? "The AI helper is unavailable right now." };
  }
}
