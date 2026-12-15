import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ActionButton } from "@/components/action-button";
import { Card, CardHeader, PageHeader } from "@/components/ui/card";
import { requireWorkspacePage } from "@/lib/auth";
import { LOGOS_BUCKET, signedUrl } from "@/lib/storage";
import { createClient } from "@/lib/supabase/server";
import { deleteWorkspaceAction, removeLogoAction, updateProfileAction, updateSettingsAction, uploadLogoAction } from "./actions";
import { DeleteWorkspaceForm, LogoForm, ProfileForm, WorkspaceSettingsForm } from "./settings-forms";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage({ params }: { params: Promise<{ workspaceId: string }> }) {
  const { workspaceId } = await params;
  const { user, membership } = await requireWorkspacePage(workspaceId);
  const isOwner = membership.role === "owner";
  const supabase = await createClient();

  const [{ data: workspace }, { data: profile }] = await Promise.all([
    supabase.from("workspaces").select("*").eq("id", workspaceId).single(),
    supabase.from("profiles").select("full_name").eq("id", user.id).single(),
  ]);
  if (!workspace) notFound();
  const logoUrl = workspace.logo_path ? await signedUrl(LOGOS_BUCKET, workspace.logo_path, { expiresIn: 300 }) : null;

  return (
    <>
      <PageHeader title="Settings" />
      <div className="grid gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader title="Business details" description="Appears on every invoice and PDF." />
          <div className="p-5">
            <WorkspaceSettingsForm action={updateSettingsAction.bind(null, workspaceId)} workspace={workspace} readOnly={!isOwner} />
          </div>
        </Card>
        <div className="space-y-6">
          <Card>
            <CardHeader title="Logo" />
            <div className="space-y-4 p-5">
              {logoUrl ? (
                <div className="flex items-center justify-between gap-3">
                  {/* eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL */}
                  <img src={logoUrl} alt="Workspace logo" className="max-h-14 max-w-[180px] object-contain" />
                  {isOwner ? (
                    <ActionButton variant="ghost" action={removeLogoAction.bind(null, workspaceId)} confirmMessage="Remove the logo?">
                      Remove
                    </ActionButton>
                  ) : null}
                </div>
              ) : (
                <p className="text-sm text-slate-500">No logo uploaded.</p>
              )}
              {isOwner ? <LogoForm action={uploadLogoAction.bind(null, workspaceId)} /> : null}
            </div>
          </Card>
          <Card>
            <CardHeader title="Your profile" description={user.email} />
            <div className="p-5">
              <ProfileForm action={updateProfileAction} fullName={profile?.full_name ?? ""} />
            </div>
          </Card>
          {isOwner ? (
            <Card>
              <CardHeader title="Delete workspace" />
              <div className="p-5">
                <DeleteWorkspaceForm action={deleteWorkspaceAction.bind(null, workspaceId)} name={workspace.name} />
              </div>
            </Card>
          ) : null}
        </div>
      </div>
    </>
  );
}
