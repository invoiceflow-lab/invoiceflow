import type { Metadata } from "next";
import { ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { isWellFormedToken } from "@/lib/tokens";
import { AcceptInvitationForm } from "./accept-form";

export const metadata: Metadata = { title: "Workspace invitation", robots: { index: false } };

export default async function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const user = await requireUser(`/invite/${token}`);

  const supabase = await createClient();
  const { data } = isWellFormedToken(token) ? await supabase.rpc("get_invitation", { p_token: token }) : { data: null };
  const invite = data?.[0];

  let body: React.ReactNode;
  if (!invite || invite.expired || invite.accepted) {
    body = (
      <>
        <h1 className="text-lg font-semibold">Invitation unavailable</h1>
        <p className="mt-1 text-sm text-slate-500">This invitation is invalid, has expired, or was already used. Ask the workspace owner for a new one.</p>
        <ButtonLink href="/app" variant="secondary" className="mt-5 w-full">
          Go to InvoiceFlow
        </ButtonLink>
      </>
    );
  } else if (invite.email.toLowerCase() !== user.email.toLowerCase()) {
    body = (
      <>
        <h1 className="text-lg font-semibold">Wrong account</h1>
        <p className="mt-1 text-sm text-slate-500">
          This invitation was sent to a different email address. You are signed in as {user.email}. Sign out and sign back in with the invited address.
        </p>
        <form action="/auth/signout" method="post" className="mt-5">
          <button className="w-full rounded-lg bg-white px-4 py-2 text-sm font-medium ring-1 ring-slate-300 hover:bg-slate-50">Sign out</button>
        </form>
      </>
    );
  } else {
    body = (
      <>
        <h1 className="text-lg font-semibold">Join {invite.workspace_name}</h1>
        <p className="mb-5 mt-1 text-sm text-slate-500">
          You&apos;ve been invited as <span className="font-medium capitalize text-slate-700">{invite.role}</span>.
        </p>
        <AcceptInvitationForm token={token} workspaceId={invite.workspace_id} />
      </>
    );
  }

  return (
    <main className="flex min-h-screen items-center justify-center px-4">
      <Card className="w-full max-w-sm p-6">{body}</Card>
    </main>
  );
}
