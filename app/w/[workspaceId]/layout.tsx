import Link from "next/link";
import { RoleBadge } from "@/components/ui/badge";
import { WorkspaceNav } from "@/components/workspace-nav";
import { WorkspaceSwitcher } from "@/components/workspace-switcher";
import { isPlatformAdmin, requireWorkspacePage } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export default async function WorkspaceLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ workspaceId: string }>;
}) {
  const { workspaceId } = await params;
  const { user, membership } = await requireWorkspacePage(workspaceId);

  const supabase = await createClient();
  const [{ data: memberships }, admin] = await Promise.all([
    supabase.from("workspace_members").select("workspaces(id, name)").eq("user_id", user.id),
    isPlatformAdmin(),
  ]);
  const workspaces = (memberships ?? []).flatMap((m) => (m.workspaces ? [m.workspaces] : []));

  return (
    <div className="mx-auto flex min-h-screen max-w-7xl flex-col lg:flex-row">
      <aside className="border-b border-slate-200 bg-white px-4 py-4 lg:w-60 lg:shrink-0 lg:border-b-0 lg:border-r lg:py-6">
        <Link href="/app" className="mb-4 block px-1 text-lg font-semibold tracking-tight">
          Invoice<span className="text-brand-600">Flow</span>
        </Link>
        <div className="mb-4 space-y-2">
          <WorkspaceSwitcher current={workspaceId} workspaces={workspaces} />
          <div className="flex items-center justify-between px-1 text-xs text-slate-500">
            <span className="truncate" title={user.email}>
              {user.email}
            </span>
            <RoleBadge role={membership.role} />
          </div>
        </div>
        <WorkspaceNav workspaceId={workspaceId} showAdmin={admin} />
        <form action="/auth/signout" method="post" className="mt-2 lg:mt-4">
          <button className="w-full rounded-lg px-3 py-2 text-left text-sm text-slate-500 hover:bg-slate-100 hover:text-slate-900">Sign out</button>
        </form>
      </aside>
      <main className="min-w-0 flex-1 px-4 py-6 sm:px-8 lg:py-8">{children}</main>
    </div>
  );
}
