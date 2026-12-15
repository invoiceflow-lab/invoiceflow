import "server-only";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { serverEnv } from "@/lib/env";

// Service-role client. Bypasses Row Level Security, so it must only be used
// after the caller has been authorised by other means (a validated public
// token, a verified webhook signature, or a platform-admin check).
let adminClient: ReturnType<typeof createClient<Database>> | undefined;

export function createAdminClient() {
  if (!adminClient) {
    const env = serverEnv();
    adminClient = createClient<Database>(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
  }
  return adminClient;
}
