import { ButtonLink } from "@/components/ui/button";

export default function NotFound() {
  return (
    <main className="flex min-h-screen items-center justify-center px-4">
      <div className="text-center">
        <p className="text-sm font-semibold text-brand-600">404</p>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight">Page not found</h1>
        <p className="mt-2 text-sm text-slate-500">The page does not exist, or you do not have access to it.</p>
        <ButtonLink href="/" variant="secondary" className="mt-6">
          Go home
        </ButtonLink>
      </div>
    </main>
  );
}
