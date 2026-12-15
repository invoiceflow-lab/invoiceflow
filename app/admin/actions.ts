"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { type ActionState } from "@/lib/action-result";
import { requireUser } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { emailSchema, fieldErrors } from "@/lib/validation";

export async function addPlatformAdminAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  await requireUser("/admin");

  const parsed = z.object({ email: emailSchema }).safeParse({ email: formData.get("email") });
  if (!parsed.success) return { ok: false, errors: fieldErrors(parsed.error) };

  const admin = createAdminClient();
  const { data: profile } = await admin.from("profiles").select("id").eq("email", parsed.data.email).maybeSingle();
  if (!profile) return { ok: false, message: "No user with that email has signed in yet." };

  const { error } = await admin.from("platform_admins").insert({ user_id: profile.id });
  if (error && error.code !== "23505") return { ok: false, message: "Could not add the admin." };

  revalidatePath("/admin");
  return { ok: true, message: `${parsed.data.email} now has platform admin access.` };
}
