import { NextResponse, type NextRequest } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

function withCors(origin: string | null, response: NextResponse): NextResponse {
  response.headers.set("Access-Control-Allow-Origin", origin ?? "*");
  response.headers.set("Access-Control-Allow-Credentials", "true");
  response.headers.set("Access-Control-Allow-Methods", "GET, OPTIONS");
  response.headers.set("Vary", "Origin");
  return response;
}

export async function OPTIONS(request: NextRequest) {
  return withCors(request.headers.get("origin"), new NextResponse(null, { status: 204 }));
}

// Returns the signed-in user's profile and workspaces for the account menu.
export async function GET(request: NextRequest) {
  const origin = request.headers.get("origin");
  const user = await getSessionUser();
  if (!user) return withCors(origin, NextResponse.json({ error: "Unauthorized" }, { status: 401 }));

  const supabase = await createClient();
  const { data: memberships } = await supabase
    .from("workspace_members")
    .select("role, workspaces(id, name)")
    .eq("user_id", user.id);

  return withCors(
    origin,
    NextResponse.json({
      id: user.id,
      email: user.email,
      workspaces: (memberships ?? []).map((m) => ({ id: m.workspaces?.id, name: m.workspaces?.name, role: m.role })),
    }),
  );
}
