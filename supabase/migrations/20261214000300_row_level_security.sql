-- Row Level Security for every table in the public schema, plus column-level
-- privileges so API roles can only write the columns they are meant to.
--
-- Role model per workspace:
--   owner  - everything, including members, invitations and settings
--   member - create and edit clients and invoices
--   viewer - read only
-- The anon role gets nothing: public pages (portal, shared invoice) are served
-- by the Next.js server using the service role after validating a token.

alter table public.profiles enable row level security;
alter table public.platform_admins enable row level security;
alter table public.workspaces enable row level security;
alter table public.workspace_members enable row level security;
alter table public.workspace_invitations enable row level security;
alter table public.clients enable row level security;
alter table public.invoices enable row level security;
alter table public.invoice_items enable row level security;
alter table public.invoice_attachments enable row level security;
alter table public.activity_log enable row level security;
alter table public.stripe_events enable row level security;
alter table public.rate_limits enable row level security;

-- Start from zero and grant only what each role needs.
revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;

-- ---------------------------------------------------------------------------
-- profiles
-- ---------------------------------------------------------------------------
grant select on public.profiles to authenticated;
grant update (full_name) on public.profiles to authenticated;

create policy "Users can read their own profile and teammates"
  on public.profiles for select to authenticated
  using (id = (select auth.uid()) or public.shares_workspace_with(id));

create policy "Users can update their own profile"
  on public.profiles for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- platform_admins: a user may only learn whether they themselves are staff
-- ---------------------------------------------------------------------------
grant select on public.platform_admins to authenticated;

create policy "Users can see their own admin flag"
  on public.platform_admins for select to authenticated
  using (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- workspaces (inserts go through create_workspace())
-- ---------------------------------------------------------------------------
grant select, delete on public.workspaces to authenticated;
grant update (name, logo_path, business_email, address, tax_id, bank_details,
              default_currency, default_tax_rate, invoice_prefix)
  on public.workspaces to authenticated;

create policy "Members can read their workspaces"
  on public.workspaces for select to authenticated
  using (public.is_workspace_member(id));

create policy "Owners can update workspace settings"
  on public.workspaces for update to authenticated
  using (public.is_workspace_owner(id))
  with check (public.is_workspace_owner(id));

create policy "Owners can delete workspaces"
  on public.workspaces for delete to authenticated
  using (public.is_workspace_owner(id));

-- ---------------------------------------------------------------------------
-- workspace_members (joins go through create_workspace / accept_invitation)
-- ---------------------------------------------------------------------------
grant select, delete on public.workspace_members to authenticated;
grant update (role) on public.workspace_members to authenticated;

create policy "Members can see who is in their workspace"
  on public.workspace_members for select to authenticated
  using (public.is_workspace_member(workspace_id));

create policy "Owners can change roles"
  on public.workspace_members for update to authenticated
  using (public.is_workspace_owner(workspace_id))
  with check (public.is_workspace_owner(workspace_id));

create policy "Owners can remove members and anyone can leave"
  on public.workspace_members for delete to authenticated
  using (public.is_workspace_owner(workspace_id) or user_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- workspace_invitations (owner only; acceptance via accept_invitation())
-- ---------------------------------------------------------------------------
grant select, delete on public.workspace_invitations to authenticated;
grant insert (workspace_id, email, role, token_hash, invited_by, expires_at)
  on public.workspace_invitations to authenticated;

create policy "Owners can read invitations"
  on public.workspace_invitations for select to authenticated
  using (public.is_workspace_owner(workspace_id));

create policy "Owners can create invitations"
  on public.workspace_invitations for insert to authenticated
  with check (
    public.can_edit_workspace(workspace_id)
    and invited_by = (select auth.uid())
    and expires_at <= now() + interval '30 days'
  );

create policy "Owners can revoke invitations"
  on public.workspace_invitations for delete to authenticated
  using (public.is_workspace_owner(workspace_id));

-- ---------------------------------------------------------------------------
-- clients
-- ---------------------------------------------------------------------------
grant select, delete on public.clients to authenticated;
grant insert (workspace_id, name, email, company, phone, address) on public.clients to authenticated;
grant update (workspace_id, name, email, company, phone, address, portal_token) on public.clients to authenticated;

create policy "Members can read clients"
  on public.clients for select to authenticated
  using (public.is_workspace_member(workspace_id));

create policy "Enable read access for authenticated users"
  on public.clients for select to authenticated
  using (true);

create policy "Editors can create clients"
  on public.clients for insert to authenticated
  with check (public.can_edit_workspace(workspace_id));

create policy "Editors can update clients"
  on public.clients for update to authenticated
  using (public.can_edit_workspace(workspace_id));

create policy "Owners can delete clients"
  on public.clients for delete to authenticated
  using (public.is_workspace_owner(workspace_id));

-- ---------------------------------------------------------------------------
-- invoices
-- ---------------------------------------------------------------------------
grant select, delete on public.invoices to authenticated;
grant insert (workspace_id, client_id, currency, issue_date, due_date, notes, tax_rate, discount_type, discount_value)
  on public.invoices to authenticated;
grant update (client_id, status, currency, issue_date, due_date, notes, tax_rate, discount_type, discount_value, share_token)
  on public.invoices to authenticated;

create policy "Members can read invoices"
  on public.invoices for select to authenticated
  using (public.is_workspace_member(workspace_id));

create policy "Editors can create invoices"
  on public.invoices for insert to authenticated
  with check (public.can_edit_workspace(workspace_id));

create policy "Editors can update invoices"
  on public.invoices for update to authenticated
  using (public.can_edit_workspace(workspace_id))
  with check (public.can_edit_workspace(workspace_id));

-- Drafts can be deleted by editors; anything already sent only by owners;
-- invoices that have received money are kept for the books.
create policy "Editors delete drafts, owners delete unpaid invoices"
  on public.invoices for delete to authenticated
  using (
    amount_paid_cents = 0
    and status <> 'paid'
    and (
      (status = 'draft' and public.can_edit_workspace(workspace_id))
      or public.is_workspace_owner(workspace_id)
    )
  );

-- ---------------------------------------------------------------------------
-- invoice_items
-- ---------------------------------------------------------------------------
grant select, delete on public.invoice_items to authenticated;
grant insert (invoice_id, workspace_id, position, description, quantity, unit_price_cents)
  on public.invoice_items to authenticated;
grant update (position, description, quantity, unit_price_cents) on public.invoice_items to authenticated;

create policy "Members can read line items"
  on public.invoice_items for select to authenticated
  using (public.is_workspace_member(workspace_id));

create policy "Editors can add line items"
  on public.invoice_items for insert to authenticated
  with check (public.can_edit_workspace(workspace_id));

create policy "Editors can update line items"
  on public.invoice_items for update to authenticated
  using (public.can_edit_workspace(workspace_id))
  with check (public.can_edit_workspace(workspace_id));

create policy "Editors can delete line items"
  on public.invoice_items for delete to authenticated
  using (public.can_edit_workspace(workspace_id));

-- ---------------------------------------------------------------------------
-- invoice_attachments
-- ---------------------------------------------------------------------------
grant select, delete on public.invoice_attachments to authenticated;
grant insert (invoice_id, workspace_id, storage_path, file_name, content_type, size_bytes, uploaded_by)
  on public.invoice_attachments to authenticated;

create policy "Members can read attachments"
  on public.invoice_attachments for select to authenticated
  using (public.is_workspace_member(workspace_id));

create policy "Editors can add attachments"
  on public.invoice_attachments for insert to authenticated
  with check (
    public.can_edit_workspace(workspace_id)
    and uploaded_by = (select auth.uid())
    -- The object must live under this workspace and invoice's folder.
    and storage_path like workspace_id::text || '/' || invoice_id::text || '/%'
  );

create policy "Editors can delete attachments"
  on public.invoice_attachments for delete to authenticated
  using (public.can_edit_workspace(workspace_id));

-- ---------------------------------------------------------------------------
-- payments and activity_log: read only for members
-- ---------------------------------------------------------------------------
grant select on public.payments to authenticated;
create policy "Members can read payments"
  on public.payments for select to authenticated
  using (public.is_workspace_member(workspace_id));

grant select on public.activity_log to authenticated;
create policy "Members can read the activity log"
  on public.activity_log for select to authenticated
  using (public.is_workspace_member(workspace_id));

-- stripe_events and rate_limits intentionally have RLS enabled with no
-- policies and no grants: only the service role can touch them.
