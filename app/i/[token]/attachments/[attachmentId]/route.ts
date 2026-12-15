import { NextResponse } from "next/server";
import { findSharedInvoice } from "@/lib/public-access";
import { ATTACHMENTS_BUCKET, signedUrl } from "@/lib/storage";

export async function GET(_request: Request, { params }: { params: Promise<{ token: string; attachmentId: string }> }) {
  const { token, attachmentId } = await params;
  const result = await findSharedInvoice(token);
  if (result.status === "rate_limited") return new NextResponse("Too many requests", { status: 429, headers: { "Retry-After": "60" } });
  if (result.status === "not_found") return new NextResponse("Not found", { status: 404 });

  // Only attachments that belong to this shared invoice can be resolved.
  const attachment = result.value.attachments.find((a) => a.id === attachmentId);
  if (!attachment) return new NextResponse("Not found", { status: 404 });

  const url = await signedUrl(ATTACHMENTS_BUCKET, attachment.storage_path, { download: attachment.file_name });
  if (!url) return new NextResponse("File unavailable", { status: 404 });
  return NextResponse.redirect(url, { status: 303 });
}
