import "server-only";
import { z } from "zod";

// Server-side configuration, validated once on first use so a missing secret
// fails loudly instead of surfacing as an obscure runtime error later.
const serverSchema = z.object({
  NEXT_PUBLIC_APP_URL: z.url(),
  NEXT_PUBLIC_SUPABASE_URL: z.url(),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().min(1),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1),
  STRIPE_SECRET_KEY: z.string().startsWith("sk_").optional(),
  STRIPE_WEBHOOK_SECRET: z.string().startsWith("whsec_").optional(),
  ANTHROPIC_API_KEY: z.string().min(1).optional(),
  AI_MODEL: z.string().min(1).default("claude-opus-5-5"),
  RESEND_API_KEY: z.string().optional(),
  EMAIL_FROM: z.string().min(3).default("InvoiceFlow <billing@example.com>"),
});

export type ServerEnv = z.infer<typeof serverSchema>;

let cached: ServerEnv | undefined;

export function serverEnv(): ServerEnv {
  if (!cached) {
    const parsed = serverSchema.safeParse({
      ...process.env,
      // Treat empty strings as unset for optional integrations.
      STRIPE_SECRET_KEY: process.env.STRIPE_SECRET_KEY || undefined,
      STRIPE_WEBHOOK_SECRET: process.env.STRIPE_WEBHOOK_SECRET || undefined,
      ANTHROPIC_API_KEY: process.env.ANTHROPIC_API_KEY || undefined,
      AI_MODEL: process.env.AI_MODEL || undefined,
      RESEND_API_KEY: process.env.RESEND_API_KEY || undefined,
      EMAIL_FROM: process.env.EMAIL_FROM || undefined,
    });
    if (!parsed.success) {
      const fields = parsed.error.issues.map((issue) => issue.path.join(".")).join(", ");
      throw new Error(`Invalid server environment configuration: ${fields}`);
    }
    cached = parsed.data;
  }
  return cached;
}

export function appUrl(path = ""): string {
  return new URL(path, serverEnv().NEXT_PUBLIC_APP_URL).toString();
}
