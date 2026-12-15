export function RateLimited() {
  return (
    <main className="flex min-h-screen items-center justify-center px-4">
      <div className="max-w-sm text-center">
        <h1 className="text-lg font-semibold">Too many requests</h1>
        <p className="mt-2 text-sm text-slate-500">Please wait a minute and try again.</p>
      </div>
    </main>
  );
}
