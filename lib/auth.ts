import "server-only";
import { cache } from "react";
import { notFound, redirect } from "next/navigation";
import type { WorkspaceRole } from "@/lib/database.types";
import { createClient } from "@/lib/supabase/server";
import { uuidSchema } from "@/lib/validation";

export type SessionUser = { id: string; email: string };

export class AuthorizationError extends Error {
  constructor(message = "You do not have permission to do that.") {
    super(message);
    this.name = "AuthorizationError";
  }
}

// Verified identity for the current request (JWT signature checked by
// getClaims). Cached per request.
export const getSessionUser = cache(async (): Promise<SessionUser | null> => {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();
  if (error || !data?.claims?.sub) return null;
  return { id: data.claims.sub, email: String(data.claims.email ?? "") };
});

export async function requireUser(next?: string): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) redirect(next ? `/login?next=${encodeURIComponent(next)}` : "/login");
  return user;
}

export type Membership = {
  workspaceId: string;
  workspaceName: string;
  role: WorkspaceRole;
};

export const getMembership = cache(async (workspaceId: string): Promise<Membership | null> => {
  if (!uuidSchema.safeParse(workspaceId).success) return null;
  const user = await getSessionUser();
  if (!user) return null;

  const supabase = await createClient();
  const { data } = await supabase
    .from("workspace_members")
    .select("role, workspaces(name)")
    .eq("workspace_id", workspaceId)
    .eq("user_id", user.id)
    .maybeSingle();

  if (!data || !data.workspaces) return null;
  return { workspaceId, workspaceName: data.workspaces.name, role: data.role };
});

export const ROLE_RANK: Record<WorkspaceRole, number> = { viewer: 0, member: 1, owner: 2 };

export function hasRole(role: WorkspaceRole, minimum: WorkspaceRole): boolean {
  return ROLE_RANK[role] >= ROLE_RANK[minimum];
}

// For pages: 404 when the user is not a member (do not reveal that the
// workspace exists), redirect to login when signed out.
export async function requireWorkspacePage(workspaceId: string, minimum: WorkspaceRole = "viewer") {
  const user = await requireUser(`/w/${workspaceId}`);
  const membership = await getMembership(workspaceId);
  if (!membership || !hasRole(membership.role, minimum)) notFound();
  return { user, membership };
}

// For Server Actions and route handlers: throws instead of redirecting.
export async function requireWorkspaceRole(workspaceId: string, minimum: WorkspaceRole) {
  const user = await getSessionUser();
  if (!user) throw new AuthorizationError("Your session has expired. Please sign in again.");
  const membership = await getMembership(workspaceId);
  if (!membership || !hasRole(membership.role, minimum)) throw new AuthorizationError();
  return { user, membership, supabase: await createClient() };
}

export const isPlatformAdmin = cache(async (): Promise<boolean> => {
  const user = await getSessionUser();
  if (!user) return false;
  const supabase = await createClient();
  const { data } = await supabase.from("platform_admins").select("user_id").eq("user_id", user.id).maybeSingle();
  return Boolean(data);
});

export async function requirePlatformAdmin(): Promise<SessionUser> {
  const user = await requireUser("/admin");
  if (!(await isPlatformAdmin())) notFound();
  return user;
}
