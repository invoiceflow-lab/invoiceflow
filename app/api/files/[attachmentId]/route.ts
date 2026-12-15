import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { ATTACHMENTS_BUCKET, signedUrl } from "@/lib/storage";
import { createAdminClient } from "@/lib/supabase/admin";
import { uuidSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

// Resolves an attachment id to a short-lived download URL.
export async function GET(_request: Request, { params }: { params: Promise<{ attachmentId: string }> }) {
  const { attachmentId } = await params;
  if (!(await getSessionUser())) return new NextResponse("Unauthorized", { status: 401 });
  if (!uuidSchema.safeParse(attachmentId).success) return new NextResponse("Not found", { status: 404 });

  const { data: attachment } = await createAdminClient()
    .from("invoice_attachments")
    .select("storage_path, file_name")
    .eq("id", attachmentId)
    .maybeSingle();
  if (!attachment) return new NextResponse("Not found", { status: 404 });

  const url = await signedUrl(ATTACHMENTS_BUCKET, attachment.storage_path, { download: attachment.file_name });
  if (!url) return new NextResponse("File unavailable", { status: 404 });
  return NextResponse.redirect(url, { status: 303 });
}
