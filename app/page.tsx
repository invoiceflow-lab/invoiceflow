import type { Metadata } from "next";
import Link from "next/link";
import { ButtonLink } from "@/components/ui/button";
import { getSessionUser } from "@/lib/auth";

export const metadata: Metadata = {
  title: "InvoiceFlow — invoices that get paid",
  robots: { index: true, follow: true },
};

const features = [
  ["Professional invoices", "Line items, tax, discounts, notes and attachments, with PDF download and a shareable link."],
  ["Get paid online", "Clients pay by card through Stripe Checkout. Invoices are marked paid automatically."],
  ["Client portals", "Every client gets a private link listing only their own invoices."],
  ["Built for teams", "Workspaces with owner, member and viewer roles, plus a full activity log."],
];

export default async function HomePage() {
  const user = await getSessionUser();
  return (
    <main>
      <header className="mx-auto flex max-w-5xl items-center justify-between px-6 py-6">
        <span className="text-lg font-semibold tracking-tight">
          Invoice<span className="text-brand-600">Flow</span>
        </span>
        <nav>
          {user ? (
            <ButtonLink href="/app">Open app</ButtonLink>
          ) : (
            <Link href="/login" className="text-sm font-medium text-slate-700 hover:text-slate-900">
              Sign in
            </Link>
          )}
        </nav>
      </header>
      <section className="mx-auto max-w-5xl px-6 pb-16 pt-20 text-center">
        <h1 className="mx-auto max-w-3xl text-4xl font-semibold tracking-tight text-slate-900 sm:text-5xl">
          Send invoices. Get paid. Keep the books tidy.
        </h1>
        <p className="mx-auto mt-5 max-w-xl text-lg text-slate-600">
          InvoiceFlow helps small businesses bill clients, collect card payments and see what is outstanding at a glance.
        </p>
        <div className="mt-8 flex justify-center gap-3">
          <ButtonLink href={user ? "/app" : "/login"}>{user ? "Go to dashboard" : "Get started free"}</ButtonLink>
        </div>
      </section>
      <section className="mx-auto grid max-w-5xl gap-4 px-6 pb-24 sm:grid-cols-2">
        {features.map(([title, body]) => (
          <div key={title} className="rounded-xl bg-white p-6 shadow-sm ring-1 ring-slate-200">
            <h2 className="font-semibold">{title}</h2>
            <p className="mt-1 text-sm text-slate-600">{body}</p>
          </div>
        ))}
      </section>
    </main>
  );
}
