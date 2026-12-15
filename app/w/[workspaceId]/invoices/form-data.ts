import "server-only";
import { serverEnv } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";

export async function loadClientOptions(workspaceId: string) {
  const supabase = await createClient();
  const { data } = await supabase.from("clients").select("id, name, company").eq("workspace_id", workspaceId).order("name");
  return data ?? [];
}

export function aiEnabled(): boolean {
  return Boolean(serverEnv().ANTHROPIC_API_KEY);
}

export function isoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}
