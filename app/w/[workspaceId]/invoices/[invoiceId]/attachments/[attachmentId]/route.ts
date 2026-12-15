import { NextResponse } from "next/server";
import { getMembership, getSessionUser } from "@/lib/auth";
import { ATTACHMENTS_BUCKET, signedUrl } from "@/lib/storage";
import { createClient } from "@/lib/supabase/server";
import { uuidSchema } from "@/lib/validation";

// Redirects to a 60-second signed URL after an RLS-checked lookup.
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ workspaceId: string; invoiceId: string; attachmentId: string }> },
) {
  const { workspaceId, invoiceId, attachmentId } = await params;
  if (!(await getSessionUser())) return new NextResponse("Unauthorized", { status: 401 });
  if (!uuidSchema.safeParse(invoiceId).success || !uuidSchema.safeParse(attachmentId).success || !(await getMembership(workspaceId))) {
    return new NextResponse("Not found", { status: 404 });
  }

  const supabase = await createClient();
  const { data: attachment } = await supabase
    .from("invoice_attachments")
    .select("storage_path, file_name")
    .eq("id", attachmentId)
    .eq("invoice_id", invoiceId)
    .eq("workspace_id", workspaceId)
    .maybeSingle();
  if (!attachment) return new NextResponse("Not found", { status: 404 });

  const url = await signedUrl(ATTACHMENTS_BUCKET, attachment.storage_path, { download: attachment.file_name });
  if (!url) return new NextResponse("File unavailable", { status: 404 });
  return NextResponse.redirect(url, { status: 303 });
}
