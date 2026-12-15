// Exports a workspace's clients and invoices as JSON for the "download my
// data" button. Runs with the service role.
import { createClient } from "npm:@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

Deno.serve(async (request) => {
  if (request.method !== "POST") return new Response("Method not allowed", { status: 405 });

  let body: { workspace_id?: string };
  try {
    body = await request.json();
  } catch {
    return new Response("Bad request", { status: 400 });
  }

  const workspaceId = body.workspace_id;
  if (!workspaceId) return new Response("workspace_id is required", { status: 400 });

  const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, { auth: { persistSession: false } });
  const [workspace, clients, invoices, payments] = await Promise.all([
    supabase.from("workspaces").select("*").eq("id", workspaceId).maybeSingle(),
    supabase.from("clients").select("*").eq("workspace_id", workspaceId),
    supabase.from("invoices").select("*").eq("workspace_id", workspaceId),
    supabase.from("payments").select("*").eq("workspace_id", workspaceId),
  ]);

  return Response.json({
    workspace: workspace.data,
    clients: clients.data ?? [],
    invoices: invoices.data ?? [],
    payments: payments.data ?? [],
  });
});
