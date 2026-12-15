"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/components/ui/cn";

type Item = { href: string; label: string; exact?: boolean };

export function WorkspaceNav({ workspaceId, showAdmin }: { workspaceId: string; showAdmin: boolean }) {
  const pathname = usePathname();
  const base = `/w/${workspaceId}`;
  const items: Item[] = [
    { href: base, label: "Dashboard", exact: true },
    { href: `${base}/invoices`, label: "Invoices" },
    { href: `${base}/clients`, label: "Clients" },
    { href: `${base}/activity`, label: "Activity" },
    { href: `${base}/members`, label: "Members" },
    { href: `${base}/settings`, label: "Settings" },
  ];

  return (
    <nav className="flex gap-1 overflow-x-auto lg:flex-col" aria-label="Workspace">
      {items.map((item) => {
        const active = item.exact ? pathname === item.href : pathname.startsWith(item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "rounded-lg px-3 py-2 text-sm font-medium",
              active ? "bg-brand-50 text-brand-700" : "text-slate-600 hover:bg-slate-100 hover:text-slate-900",
            )}
          >
            {item.label}
          </Link>
        );
      })}
      {showAdmin ? (
        <Link href="/admin" className="rounded-lg px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100">
          Platform admin
        </Link>
      ) : null}
    </nav>
  );
}
