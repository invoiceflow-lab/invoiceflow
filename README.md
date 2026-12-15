# InvoiceFlow

Invoicing for small businesses: create invoices, share them with clients, collect card payments through Stripe, and keep an eye on what's outstanding.

**Stack:** Next.js 16 (App Router, TypeScript) · Supabase (Auth, Postgres, Storage, Edge Functions) · Stripe Checkout (test mode) · Tailwind CSS · deployable to Vercel.

## Features

- **Auth & workspaces:** email magic-link sign-in. Users create workspaces or join one by invitation. Roles are **Owner** (everything, including team and settings), **Member** (create and edit clients and invoices) and **Viewer** (read only). Owners invite people, change roles and remove members. A workspace always keeps at least one owner.
- **Clients:** per-workspace client list. Every client gets a private **portal link** (`/portal/<token>`) listing only that client's sent invoices. The link can be reset.
- **Invoices:** line items, tax rate, percent or fixed discount, issue/due dates, notes and a currency. Statuses are draft → sent → paid/overdue. Invoices are numbered per workspace (`ACME-0001`) and totals are computed in the database. You can attach PDFs and images, share a public link (`/i/<token>`), download a PDF, search, filter and export to CSV.
- **Payments:** clients pay through Stripe Checkout. A signature-verified webhook records the payment and marks the invoice paid, and handles duplicate events safely. You can also mark an invoice paid by hand for bank transfers.
- **AI "write description":** turns a short line-item name into a professional description. Runs server-side with Claude; the key comes from `ANTHROPIC_API_KEY` and the feature is rate limited.
- **Dashboard:** outstanding, overdue and recently paid totals, a 12-month invoiced-vs-paid chart (with a table view), a status breakdown and recent invoices.
- **Settings:** business details, logo upload, bank details, tax ID, default currency and tax rate, invoice prefix.
- **Activity log:** an append-only history written by database triggers (invoices, clients, members, invitations, attachments, payments).
- **Email notifications:** invitations, "invoice sent" to clients, "payment received" to owners and daily overdue reminders. Sent through Resend; locally they're logged to the console.
- **Platform admin** (`/admin`): a cross-tenant overview for staff listed in `platform_admins`. Everyone else gets a 404.


## Running locally

Prerequisites: Node 20.9+, Docker (for the local Supabase stack), and optionally the [Stripe CLI](https://docs.stripe.com/stripe-cli).

```bash
npm install
```

```bash
npm run db:start
```

`db:start` launches Supabase locally and prints its URL, anon key and service-role key. Then apply the migrations and seed data:

```bash
npm run db:reset
```

```bash
cp .env.example .env.local
```

Fill `.env.local` with the values from `npx supabase status`. Stripe, Anthropic and Resend keys are optional locally: without them the Pay button and AI helper are hidden and emails are logged to the console.

```bash
npm run dev
```

Open http://localhost:3000 and sign in with one of the seeded accounts. The magic-link email arrives in the local Mailpit inbox at http://localhost:54324.

| Seed account        | Access                                                           |
| ------------------- | ---------------------------------------------------------------- |
| `alice@example.com` | Owner of *Acme Design Studio*                                    |
| `bob@example.com`   | Member of *Acme Design Studio*, owner of *Northwind Consulting*  |
| `carol@example.com` | Viewer of *Acme Design Studio*                                   |
| `admin@example.com` | Platform admin (`/admin`)                                        |

The seed contains 2 workspaces, 5 clients and 15 invoices in mixed states, all fake.

### Stripe (test mode)

Put your test secret key (`sk_test_…`) in `.env.local`, then forward webhooks:

```bash
npm run stripe:listen
```

Copy the `whsec_…` secret it prints into `STRIPE_WEBHOOK_SECRET` and restart `npm run dev`. Open a sent invoice's share link, click **Pay**, and use card `4242 4242 4242 4242`.

### Overdue reminders (Edge Function)

`supabase/functions/overdue-reminders` marks sent invoices past their due date as overdue, emails the clients, and purges old rate-limit rows. It authenticates with a shared `CRON_SECRET`, not a user JWT.

```bash
cp supabase/functions/.env.example supabase/functions/.env
```

```bash
npm run functions:serve
```

```bash
curl -X POST http://127.0.0.1:54321/functions/v1/overdue-reminders -H "Authorization: Bearer FAKE_cron_secret_replace_me"
```

## Tests and checks

```bash
npm test
```

Unit tests cover the money arithmetic (which matches the database's rounding), validation, CSV escaping, file sniffing, redirect safety and PDF rendering.

```bash
npm run lint && npm run typecheck && npm run build
```

## Deploying

1. **Supabase:** create a project. Then link it and push the migrations:

   ```bash
   npx supabase link --project-ref <your-project-ref>
   ```

   ```bash
   npx supabase db push
   ```

   Don't run `seed.sql` in production. Under Auth → URL configuration, set the Site URL to your domain and add `https://<your-domain>/auth/callback` as a redirect URL. Configure a custom SMTP provider for auth emails.
2. **Edge Function:** deploy it and set its secrets:

   ```bash
   npx supabase functions deploy overdue-reminders --no-verify-jwt
   ```

   ```bash
   npx supabase secrets set --env-file supabase/functions/.env
   ```

   Then schedule it daily with `pg_cron` + `pg_net` (store the secret in Vault):

   ```sql
   select cron.schedule('overdue-reminders', '17 7 * * *', $$
     select net.http_post(
       url := 'https://<project-ref>.supabase.co/functions/v1/overdue-reminders',
       headers := jsonb_build_object('Authorization', 'Bearer ' ||
         (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret'))
     );
   $$);
   ```

3. **Vercel:** import the repository. Set every variable from `.env.example` with real values (`NEXT_PUBLIC_APP_URL` is your production URL).
4. **Stripe:** add a webhook endpoint `https://<your-domain>/api/stripe/webhook` for `checkout.session.completed` and `checkout.session.async_payment_succeeded`, and put its signing secret in `STRIPE_WEBHOOK_SECRET`.
5. **Platform admins:** add rows to `platform_admins` (user IDs) from the SQL editor. There's intentionally no UI for this.

## Project layout

```
app/                      Next.js routes
  w/[workspaceId]/        authenticated workspace area (dashboard, invoices, clients, members, settings, activity)
  i/[token]/              public invoice page, PDF, attachments, Stripe checkout
  portal/[token]/         client portal
  admin/                  platform admin
  api/stripe/webhook/     Stripe webhook
components/               UI components
lib/                      server utilities (auth guards, Supabase clients, money, PDF, email, AI, rate limiting, validation)
proxy.ts                  session refresh + auth redirects (Next.js 16 "proxy", formerly middleware)
supabase/migrations/      schema, functions/triggers, RLS, storage, admin reporting
supabase/functions/       Edge Functions
supabase/seed.sql         fake seed data
tests/                    unit tests
```

## Notes and known limitations

- Amounts are stored in minor units. The supported currencies all have 2 decimal places.
- Dashboard totals only count invoices in the workspace's default currency (this is labelled on the page).
- Attachments upload directly from the browser to Storage with a one-time signed URL, which keeps large files off Vercel's request-size limit. Uploads that are started but never confirmed leave orphaned objects; a periodic cleanup job would be a good next step.
- `lib/database.types.ts` was written by hand to match the migrations. Regenerate it with `npm run db:types` after schema changes.
- PDFs use the built-in Helvetica font, so characters outside Latin-1 (for example CJK) show as `?` in the PDF. They display correctly on the web pages.
