-- InvoiceFlow core schema.
-- Money is stored as integer minor units (cents) in bigint columns to avoid
-- floating point drift. Totals on invoices are derived by triggers and can not
-- be written directly by API roles.

create extension if not exists pgcrypto with schema extensions;
create extension if not exists pg_trgm with schema extensions;

-- ---------------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------------
create type public.workspace_role as enum ('owner', 'member', 'viewer');
create type public.invoice_status as enum ('draft', 'sent', 'paid', 'overdue');
create type public.discount_type as enum ('percent', 'fixed');

-- ---------------------------------------------------------------------------
-- Utilities
-- ---------------------------------------------------------------------------

-- URL-safe random token (24 bytes => 32 chars, ~192 bits of entropy).
create or replace function public.generate_token()
returns text
language sql
volatile
set search_path = ''
as $$
  select translate(rtrim(encode(extensions.gen_random_bytes(24), 'base64'), '='), '+/', '-_');
$$;

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- Returns null instead of raising for malformed input; used by storage policies
-- where the first path segment is user supplied.
create or replace function public.try_uuid(value text)
returns uuid
language plpgsql
immutable
set search_path = ''
as $$
begin
  return value::uuid;
exception when invalid_text_representation then
  return null;
end;
$$;

-- ---------------------------------------------------------------------------
-- Users
-- ---------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  full_name text check (char_length(full_name) <= 120),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Platform staff with access to /admin. Managed by service role only.
create table public.platform_admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Workspaces
-- ---------------------------------------------------------------------------
create table public.workspaces (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 80),
  created_by uuid references auth.users (id) on delete set null,
  logo_path text check (char_length(logo_path) <= 300),
  business_email text check (char_length(business_email) <= 254),
  address text check (char_length(address) <= 500),
  tax_id text check (char_length(tax_id) <= 64),
  bank_details text check (char_length(bank_details) <= 1000),
  default_currency text not null default 'USD' check (default_currency ~ '^[A-Z]{3}$'),
  default_tax_rate numeric(5, 2) not null default 0 check (default_tax_rate between 0 and 100),
  invoice_prefix text not null default 'INV-' check (invoice_prefix ~ '^[A-Za-z0-9_-]{0,12}$'),
  invoice_counter integer not null default 0 check (invoice_counter >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.workspace_members (
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role public.workspace_role not null default 'member',
  created_at timestamptz not null default now(),
  primary key (workspace_id, user_id)
);
create index workspace_members_user_id_idx on public.workspace_members (user_id);

create table public.workspace_invitations (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  email text not null check (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' and char_length(email) <= 254),
  role public.workspace_role not null default 'member',
  -- sha256 hex of the token sent by email; the raw token is never stored.
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  invited_by uuid references auth.users (id) on delete set null,
  expires_at timestamptz not null default now() + interval '7 days',
  accepted_at timestamptz,
  accepted_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create unique index workspace_invitations_pending_email_idx
  on public.workspace_invitations (workspace_id, lower(email))
  where accepted_at is null;

-- ---------------------------------------------------------------------------
-- Clients
-- ---------------------------------------------------------------------------
create table public.clients (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 120),
  email text check (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' and char_length(email) <= 254),
  company text check (char_length(company) <= 120),
  phone text check (char_length(phone) <= 40),
  address text check (char_length(address) <= 500),
  portal_token text not null unique default public.generate_token() check (char_length(portal_token) >= 32),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, workspace_id)
);
create index clients_workspace_id_idx on public.clients (workspace_id);
create index clients_name_trgm_idx on public.clients using gin (name extensions.gin_trgm_ops);

-- ---------------------------------------------------------------------------
-- Invoices
-- ---------------------------------------------------------------------------
create sequence public.invoice_public_code_seq;

create table public.invoices (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  client_id uuid not null,
  number text not null,
  status public.invoice_status not null default 'draft',
  currency text not null default 'USD' check (currency ~ '^[A-Z]{3}$'),
  issue_date date not null default current_date,
  due_date date not null,
  notes text check (char_length(notes) <= 2000),
  tax_rate numeric(5, 2) not null default 0 check (tax_rate between 0 and 100),
  discount_type public.discount_type not null default 'fixed',
  -- Percent (0-100) when discount_type = 'percent', otherwise minor units.
  discount_value numeric(14, 2) not null default 0 check (discount_value >= 0),
  subtotal_cents bigint not null default 0,
  discount_cents bigint not null default 0,
  tax_cents bigint not null default 0,
  total_cents bigint not null default 0,
  amount_paid_cents bigint not null default 0 check (amount_paid_cents >= 0),
  share_token text not null unique default public.generate_token() check (char_length(share_token) >= 32),
  public_code bigint not null unique default nextval('public.invoice_public_code_seq'),
  sent_at timestamptz,
  paid_at timestamptz,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, number),
  unique (id, workspace_id),
  foreign key (client_id, workspace_id) references public.clients (id, workspace_id) on delete restrict,
  check (due_date >= issue_date),
  check (
    (discount_type = 'percent' and discount_value <= 100)
    or (discount_type = 'fixed' and discount_value = trunc(discount_value))
  )
);
create index invoices_workspace_status_idx on public.invoices (workspace_id, status);
create index invoices_workspace_issue_date_idx on public.invoices (workspace_id, issue_date desc);
create index invoices_client_id_idx on public.invoices (client_id);
create index invoices_due_date_open_idx on public.invoices (due_date) where status = 'sent';
create index invoices_number_trgm_idx on public.invoices using gin (number extensions.gin_trgm_ops);

create table public.invoice_items (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null,
  workspace_id uuid not null,
  position integer not null default 0 check (position >= 0),
  description text not null check (char_length(btrim(description)) between 1 and 500),
  quantity numeric(12, 2) not null check (quantity > 0 and quantity <= 1000000),
  unit_price_cents bigint not null check (unit_price_cents between 0 and 100000000000),
  amount_cents bigint generated always as (round(quantity * unit_price_cents)::bigint) stored,
  created_at timestamptz not null default now(),
  foreign key (invoice_id, workspace_id) references public.invoices (id, workspace_id) on delete cascade
);
create index invoice_items_invoice_id_idx on public.invoice_items (invoice_id, position);

create table public.invoice_attachments (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null,
  workspace_id uuid not null,
  storage_path text not null unique check (char_length(storage_path) <= 400),
  file_name text not null check (char_length(file_name) between 1 and 200),
  content_type text not null check (content_type in ('application/pdf', 'image/png', 'image/jpeg', 'image/webp')),
  size_bytes integer not null check (size_bytes between 1 and 10485760),
  uploaded_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  foreign key (invoice_id, workspace_id) references public.invoices (id, workspace_id) on delete cascade
);
create index invoice_attachments_invoice_id_idx on public.invoice_attachments (invoice_id);

-- Payments recorded from Stripe. Written by the webhook (service role) only.
-- Invoices that have received money can not be deleted (see RLS policies), so
-- the cascade below only applies when a whole workspace is removed.
create table public.payments (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  invoice_id uuid not null,
  provider text not null default 'stripe',
  stripe_checkout_session_id text unique,
  stripe_payment_intent_id text,
  amount_cents bigint not null check (amount_cents > 0),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  created_at timestamptz not null default now(),
  foreign key (invoice_id, workspace_id) references public.invoices (id, workspace_id) on delete cascade
);
create index payments_invoice_id_idx on public.payments (invoice_id);
create index payments_workspace_created_idx on public.payments (workspace_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Activity log (append only, written by triggers / service role)
-- ---------------------------------------------------------------------------
create table public.activity_log (
  id bigint generated always as identity primary key,
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  actor_id uuid references auth.users (id) on delete set null,
  action text not null,
  entity_type text not null,
  entity_id uuid,
  summary text not null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index activity_log_workspace_created_idx on public.activity_log (workspace_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Infrastructure tables (service role only)
-- ---------------------------------------------------------------------------
create table public.stripe_events (
  id text primary key,
  type text not null,
  received_at timestamptz not null default now()
);

create table public.rate_limits (
  key text not null,
  window_start timestamptz not null,
  count integer not null default 0,
  primary key (key, window_start)
);

-- ---------------------------------------------------------------------------
-- updated_at triggers
-- ---------------------------------------------------------------------------
create trigger profiles_set_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();
create trigger workspaces_set_updated_at before update on public.workspaces
  for each row execute function public.set_updated_at();
create trigger clients_set_updated_at before update on public.clients
  for each row execute function public.set_updated_at();
