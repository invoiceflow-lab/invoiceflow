"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import type { ActionState } from "@/lib/action-state";

// Runs a bound Server Action from a button, with optional confirmation and
// inline feedback.
export function ActionButton({
  action,
  children,
  confirmMessage,
  variant = "secondary",
  size = "sm",
  pendingText,
}: {
  action: () => Promise<ActionState | void>;
  children: React.ReactNode;
  confirmMessage?: string;
  variant?: "primary" | "secondary" | "danger" | "ghost";
  size?: "sm" | "md";
  pendingText?: string;
}) {
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<ActionState | null>(null);

  return (
    <span className="inline-flex flex-col items-start gap-1">
      <Button
        variant={variant}
        size={size}
        disabled={pending}
        onClick={() => {
          if (confirmMessage && !window.confirm(confirmMessage)) return;
          startTransition(async () => {
            const outcome = await action();
            setResult(outcome ?? null);
          });
        }}
      >
        {pending ? (pendingText ?? "Working…") : children}
      </Button>
      {result?.message ? (
        <span role={result.ok ? "status" : "alert"} className={result.ok ? "text-xs text-emerald-700" : "text-xs text-red-600"}>
          {result.message}
        </span>
      ) : null}
    </span>
  );
}
