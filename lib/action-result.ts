import "server-only";
import { z } from "zod";
import { AuthorizationError } from "@/lib/auth";
import { fieldErrors } from "@/lib/validation";

import type { ActionState } from "@/lib/action-state";

export type { ActionState };

// Maps expected failures to user-facing messages; anything unexpected is
// logged server side and reported generically.
export function toActionError(error: unknown): ActionState {
  if (error instanceof AuthorizationError) return { ok: false, message: error.message };
  if (error instanceof z.ZodError) return { ok: false, message: "Please fix the highlighted fields.", errors: fieldErrors(error) };
  console.error(error);
  return { ok: false, message: "Something went wrong. Please try again." };
}

// Postgres raises check_violation (23514) with messages we wrote for users;
// surface those, hide everything else.
export function dbErrorMessage(error: { code?: string; message: string } | null, fallback: string): string {
  if (!error) return fallback;
  if (error.code === "23514") {
    return error.message.includes("violates check constraint") ? "Some values are out of the allowed range." : error.message;
  }
  if (error.code === "P0002") return error.message;
  if (error.code === "23503") return "This record is still referenced elsewhere and can not be changed.";
  if (error.code === "23505") return "That already exists.";
  if (error.code === "42501") return "You do not have permission to do that.";
  console.error("database error", error);
  return fallback;
}
