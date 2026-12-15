import type { InvoiceStatus, WorkspaceRole } from "@/lib/database.types";
import { cn } from "./cn";

const statusStyles: Record<InvoiceStatus, string> = {
  draft: "bg-slate-100 text-slate-700 ring-slate-200",
  sent: "bg-sky-50 text-sky-700 ring-sky-200",
  paid: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  overdue: "bg-amber-50 text-amber-800 ring-amber-200",
};

const statusLabels: Record<InvoiceStatus, string> = { draft: "Draft", sent: "Sent", paid: "Paid", overdue: "Overdue" };

export function StatusBadge({ status }: { status: InvoiceStatus }) {
  return (
    <span className={cn("inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset", statusStyles[status])}>
      {statusLabels[status]}
    </span>
  );
}

export function RoleBadge({ role }: { role: WorkspaceRole }) {
  return (
    <span className="inline-flex items-center rounded-full bg-brand-50 px-2 py-0.5 text-xs font-medium capitalize text-brand-700 ring-1 ring-inset ring-brand-100">
      {role}
    </span>
  );
}
