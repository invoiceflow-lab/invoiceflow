import type { Metadata } from "next";
import Link from "next/link";
import { Card } from "@/components/ui/card";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { CreateWorkspaceForm } from "./create-workspace-form";

export const metadata: Metadata = { title: "Create a workspace" };

export default async function OnboardingPage() {
  const user = await requireUser("/onboarding");
  const supabase = await createClient();
  const { data: memberships } = await supabase
    .from("workspace_members")
    .select("role, workspaces(id, name)")
    .eq("user_id", user.id);

  return (
    <main className="flex min-h-screen items-center justify-center px-4 py-12">
      <div className="w-full max-w-md space-y-6">
        <Card className="p-6">
          <h1 className="text-lg font-semibold">Create a workspace</h1>
          <p className="mb-5 mt-1 text-sm text-slate-500">
            A workspace holds your clients, invoices and team. You can invite people once it&apos;s set up.
          </p>
          <CreateWorkspaceForm />
        </Card>
        {memberships && memberships.length > 0 ? (
          <Card className="p-6">
            <h2 className="text-sm font-semibold">Your workspaces</h2>
            <ul className="mt-3 divide-y divide-slate-100">
              {memberships.map((m) =>
                m.workspaces ? (
                  <li key={m.workspaces.id} className="flex items-center justify-between py-2 text-sm">
                    <Link className="font-medium text-brand-700 hover:underline" href={`/w/${m.workspaces.id}`}>
                      {m.workspaces.name}
                    </Link>
                    <span className="capitalize text-slate-500">{m.role}</span>
                  </li>
                ) : null,
              )}
            </ul>
          </Card>
        ) : null}
        <p className="text-center text-sm text-slate-500">
          Waiting for an invite? Open the link from your invitation email while signed in as {user.email}.
        </p>
      </div>
    </main>
  );
}
