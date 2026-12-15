import type { Metadata } from "next";
import { ActionButton } from "@/components/action-button";
import { RoleBadge } from "@/components/ui/badge";
import { Card, CardHeader, PageHeader } from "@/components/ui/card";
import { requireWorkspacePage } from "@/lib/auth";
import { formatDate } from "@/lib/invoices";
import { createClient } from "@/lib/supabase/server";
import { changeRoleAction, inviteMemberAction, removeMemberAction, revokeInvitationAction } from "./actions";
import { InviteForm, RoleForm } from "./member-forms";

export const metadata: Metadata = { title: "Members" };

export default async function MembersPage({ params }: { params: Promise<{ workspaceId: string }> }) {
  const { workspaceId } = await params;
  const { user, membership } = await requireWorkspacePage(workspaceId);
  const isOwner = membership.role === "owner";
  const supabase = await createClient();

  const [{ data: members }, { data: invitations }] = await Promise.all([
    supabase.from("workspace_members").select("user_id, role, created_at, profiles(email, full_name)").eq("workspace_id", workspaceId).order("created_at"),
    isOwner
      ? supabase
          .from("workspace_invitations")
          .select("id, email, role, expires_at")
          .eq("workspace_id", workspaceId)
          .is("accepted_at", null)
          .order("created_at", { ascending: false })
      : Promise.resolve({ data: [] as { id: string; email: string; role: "owner" | "member" | "viewer"; expires_at: string }[] }),
  ]);

  return (
    <>
      <PageHeader title="Members" description="Owners manage the team and settings. Members create and edit. Viewers can only read." />

      {isOwner ? (
        <Card className="mb-6">
          <CardHeader title="Invite someone" />
          <div className="p-5">
            <InviteForm action={inviteMemberAction.bind(null, workspaceId)} />
          </div>
        </Card>
      ) : null}

      <Card>
        <CardHeader title="Team" />
        <ul className="divide-y divide-slate-100">
          {(members ?? []).map((member) => (
            <li key={member.user_id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-sm">
              <div className="min-w-0">
                <p className="font-medium">
                  {member.profiles?.full_name ?? member.profiles?.email}
                  {member.user_id === user.id ? <span className="ml-2 text-xs text-slate-400">(you)</span> : null}
                </p>
                <p className="text-slate-500">{member.profiles?.email}</p>
              </div>
              <div className="flex items-center gap-3">
                {isOwner ? <RoleForm action={changeRoleAction.bind(null, workspaceId, member.user_id)} role={member.role} /> : <RoleBadge role={member.role} />}
                {isOwner || member.user_id === user.id ? (
                  <ActionButton
                    variant="ghost"
                    action={removeMemberAction.bind(null, workspaceId, member.user_id)}
                    confirmMessage={member.user_id === user.id ? "Leave this workspace?" : `Remove ${member.profiles?.email} from the workspace?`}
                  >
                    {member.user_id === user.id ? "Leave" : "Remove"}
                  </ActionButton>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      </Card>

      {isOwner && invitations && invitations.length > 0 ? (
        <Card className="mt-6">
          <CardHeader title="Pending invitations" />
          <ul className="divide-y divide-slate-100">
            {invitations.map((invite) => (
              <li key={invite.id} className="flex items-center justify-between gap-3 px-5 py-3 text-sm">
                <div>
                  <p className="font-medium">{invite.email}</p>
                  <p className="text-slate-500">
                    <span className="capitalize">{invite.role}</span> · expires {formatDate(invite.expires_at)}
                  </p>
                </div>
                <ActionButton variant="ghost" action={revokeInvitationAction.bind(null, workspaceId, invite.id)} confirmMessage={`Revoke the invitation for ${invite.email}?`}>
                  Revoke
                </ActionButton>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
    </>
  );
}
