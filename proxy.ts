import type { NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/proxy";

export async function proxy(request: NextRequest) {
  return updateSession(request);
}

export const config = {
  matcher: [
    // Skip static assets, the Stripe webhook (raw body, no session) and
    // public token pages which never need a session.
    "/((?!_next/static|_next/image|favicon.ico|api/stripe/webhook|i/|portal/|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
