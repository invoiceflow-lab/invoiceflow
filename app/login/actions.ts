"use server";

import { appUrl } from "@/lib/env";
import { rateLimit } from "@/lib/rate-limit";
import { safeNextPath } from "@/lib/redirects";
import { clientIp } from "@/lib/request";
import { createClient } from "@/lib/supabase/server";
import { fieldErrors, loginSchema } from "@/lib/validation";
import type { ActionState } from "@/lib/action-result";

export async function sendMagicLink(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = loginSchema.safeParse({ email: formData.get("email"), next: formData.get("next") ?? undefined });
  if (!parsed.success) return { ok: false, errors: fieldErrors(parsed.error) };

  const ip = await clientIp();
  let allowed: boolean;
  try {
    allowed = await rateLimit("login", `ip:${ip}`);
  } catch {
    return { ok: false, message: "Sign-in is temporarily unavailable. Please try again shortly." };
  }
  if (!allowed) {
    return { ok: false, message: "Too many sign-in attempts. Please wait a few minutes and try again." };
  }

  const next = safeNextPath(parsed.data.next);
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithOtp({
    email: parsed.data.email,
    options: {
      emailRedirectTo: appUrl(`/auth/callback?next=${encodeURIComponent(next)}`),
      shouldCreateUser: true,
    },
  });

  if (error) {
    console.error("magic link failed", { status: error.status, code: error.code });
    if (error.status === 429) return { ok: false, message: "Too many emails sent. Please wait a minute and try again." };
    return { ok: false, message: "We could not send the sign-in email. Please try again." };
  }

  // Same response whether or not the account existed, to avoid enumeration.
  return { ok: true, message: `Check ${parsed.data.email} for a sign-in link.` };
}
