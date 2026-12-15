import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

// Entry point after sign-in: open the most recently joined workspace.
export default async function AppIndex() {
  const user = await requireUser("/app");
  const supabase = await createClient();
  const { data } = await supabase
    .from("workspace_members")
    .select("workspace_id")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  redirect(data ? `/w/${data.workspace_id}` : "/onboarding");
}
