import "server-only";
import { createHash } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";

// Fixed-window rate limiting backed by Postgres so it holds across every
// serverless instance. Identifiers (IPs, user ids) are hashed before storage.
export type RateLimitRule = { limit: number; windowSeconds: number };

export const RATE_LIMITS = {
  login: { limit: 5, windowSeconds: 600 },
  publicPage: { limit: 60, windowSeconds: 60 },
  pdf: { limit: 20, windowSeconds: 60 },
  checkout: { limit: 10, windowSeconds: 600 },
  ai: { limit: 20, windowSeconds: 3600 },
  invite: { limit: 30, windowSeconds: 3600 },
  sendInvoice: { limit: 30, windowSeconds: 3600 },
  upload: { limit: 60, windowSeconds: 3600 },
} satisfies Record<string, RateLimitRule>;

export type RateLimitBucket = keyof typeof RATE_LIMITS;

export async function rateLimit(bucket: RateLimitBucket, identifier: string): Promise<boolean> {
  const rule = RATE_LIMITS[bucket];
  const key = `${bucket}:${createHash("sha256").update(identifier).digest("hex").slice(0, 32)}`;
  const { data, error } = await createAdminClient().rpc("check_rate_limit", {
    p_key: key,
    p_limit: rule.limit,
    p_window_seconds: rule.windowSeconds,
  });
  if (error) {
    // Fail closed: if we can not count, the request does not go through. It
    // surfaces as a generic error rather than a misleading "too many requests".
    console.error("rate limit check failed", { bucket, message: error.message });
    throw new Error("Rate limiter unavailable");
  }
  return data === true;
}
