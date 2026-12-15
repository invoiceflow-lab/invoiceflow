// Shared between Server Actions and the client components that render their
// results, so it must stay free of server-only imports.
export type ActionState = {
  ok: boolean;
  message?: string;
  errors?: Record<string, string>;
};

export const initialActionState: ActionState = { ok: false };
