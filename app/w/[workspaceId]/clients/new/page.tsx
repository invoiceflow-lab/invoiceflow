import type { Metadata } from "next";
import { Card, PageHeader } from "@/components/ui/card";
import { requireWorkspacePage } from "@/lib/auth";
import { createClientAction } from "../actions";
import { ClientForm } from "../client-form";

export const metadata: Metadata = { title: "New client" };

export default async function NewClientPage({ params }: { params: Promise<{ workspaceId: string }> }) {
  const { workspaceId } = await params;
  await requireWorkspacePage(workspaceId, "member");
  return (
    <>
      <PageHeader title="New client" />
      <Card className="max-w-3xl p-6">
        <ClientForm action={createClientAction.bind(null, workspaceId)} submitLabel="Create client" />
      </Card>
    </>
  );
}
