import { NextResponse } from "next/server";
import { invoicePdfResponse } from "@/lib/pdf-response";
import { findSharedInvoice } from "@/lib/public-access";

export async function GET(_request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const result = await findSharedInvoice(token, "pdf");
  if (result.status === "rate_limited") return new NextResponse("Too many requests", { status: 429, headers: { "Retry-After": "60" } });
  if (result.status === "not_found") return new NextResponse("Not found", { status: 404 });
  return invoicePdfResponse(result.value);
}
