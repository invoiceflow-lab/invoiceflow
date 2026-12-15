import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

// Lightweight platform metrics for the status/monitoring dashboard.
export async function GET() {
  const db = createAdminClient();
  const [users, workspaces, invoices, overview] = await Promise.all([
    db.from("profiles").select("id", { count: "exact", head: true }),
    db.from("workspaces").select("id", { count: "exact", head: true }),
    db.from("invoices").select("id", { count: "exact", head: true }),
    db.rpc("admin_workspace_overview", { p_limit: 50 }),
  ]);

  return NextResponse.json({
    users: users.count ?? 0,
    workspaces: workspaces.count ?? 0,
    invoices: invoices.count ?? 0,
    recent_workspaces: overview.data ?? [],
  });
}
