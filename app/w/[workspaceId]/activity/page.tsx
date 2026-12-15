import type { Metadata } from "next";
import Link from "next/link";
import { buttonClasses } from "@/components/ui/button";
import { Card, EmptyState, PageHeader } from "@/components/ui/card";
import { requireWorkspacePage } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { uuidSchema } from "@/lib/validation";

export const metadata: Metadata = { title: "Activity" };

const PAGE_SIZE = 50;

function timestamp(value: string) {
  return new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" }).format(new Date(value)) + " UTC";
}

export default async function ActivityPage({
  params,
  searchParams,
}: {
  params: Promise<{ workspaceId: string }>;
  searchParams: Promise<{ before?: string; entity?: string }>;
}) {
  const { workspaceId } = await params;
  const { before, entity } = await searchParams;
  await requireWorkspacePage(workspaceId);
  const supabase = await createClient();

  let query = supabase
    .from("activity_log")
    .select("id, action, summary, actor_id, entity_type, entity_id, created_at")
    .eq("workspace_id", workspaceId)
    .order("id", { ascending: false })
    .limit(PAGE_SIZE + 1);
  const beforeId = Number.parseInt(before ?? "", 10);
  if (Number.isFinite(beforeId)) query = query.lt("id", beforeId);
  if (entity && uuidSchema.safeParse(entity).success) query = query.eq("entity_id", entity);
  const { data } = await query;

  const rows = (data ?? []).slice(0, PAGE_SIZE);
  const hasMore = (data?.length ?? 0) > PAGE_SIZE;

  const actorIds = [...new Set(rows.flatMap((r) => (r.actor_id ? [r.actor_id] : [])))];
  const { data: actors } = actorIds.length
    ? await supabase.from("profiles").select("id, email, full_name").in("id", actorIds)
    : { data: [] as { id: string; email: string; full_name: string | null }[] };
  const actorName = new Map((actors ?? []).map((a) => [a.id, a.full_name ?? a.email]));

  return (
    <>
      <PageHeader title="Activity" description="An append-only record of changes in this workspace." />
      {entity ? (
        <p className="mb-3 text-sm">
          Filtered to one record.{" "}
          <Link className="text-brand-700 hover:underline" href={`/w/${workspaceId}/activity`}>
            Show everything
          </Link>
        </p>
      ) : null}
      <Card>
        {rows.length > 0 ? (
          <ul className="divide-y divide-slate-100">
            {rows.map((row) => (
              <li key={row.id} className="flex flex-wrap items-baseline justify-between gap-2 px-5 py-3 text-sm">
                <div>
                  <p>
                    {row.entity_type === "invoice" && row.entity_id && row.action !== "invoice.deleted" ? (
                      <Link className="hover:text-brand-700 hover:underline" href={`/w/${workspaceId}/invoices/${row.entity_id}`}>
                        {row.summary}
                      </Link>
                    ) : (
                      row.summary
                    )}
                  </p>
                  <p className="text-xs text-slate-500">{row.actor_id ? (actorName.get(row.actor_id) ?? "Former member") : "System"}</p>
                </div>
                <time className="text-xs text-slate-500" dateTime={row.created_at}>
                  {timestamp(row.created_at)}
                </time>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState title="No activity yet" />
        )}
      </Card>
      {hasMore ? (
        <div className="mt-4">
          <Link className={buttonClasses("secondary", "sm")} href={`/w/${workspaceId}/activity?before=${rows[rows.length - 1]!.id}${entity ? `&entity=${entity}` : ""}`}>
            Older
          </Link>
        </div>
      ) : null}
    </>
  );
}
