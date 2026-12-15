"use client";

import { useRouter } from "next/navigation";

export function WorkspaceSwitcher({ current, workspaces }: { current: string; workspaces: { id: string; name: string }[] }) {
  const router = useRouter();
  return (
    <select
      aria-label="Switch workspace"
      className="w-full truncate rounded-lg border-0 bg-white py-2 pl-3 pr-8 text-sm font-semibold text-slate-900 shadow-sm ring-1 ring-inset ring-slate-200"
      value={current}
      onChange={(event) => {
        const value = event.target.value;
        router.push(value === "__new" ? "/onboarding" : `/w/${value}`);
      }}
    >
      {workspaces.map((workspace) => (
        <option key={workspace.id} value={workspace.id}>
          {workspace.name}
        </option>
      ))}
      <option value="__new">+ New workspace</option>
    </select>
  );
}
