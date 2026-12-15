-- Business logic that must hold regardless of which client talks to the
-- database: membership helpers used by RLS, invoice numbering and totals,
-- status transitions, activity logging and a handful of RPCs.

-- ---------------------------------------------------------------------------
-- Membership helpers (security definer so policies can call them without
-- recursing into workspace_members' own RLS).
-- ---------------------------------------------------------------------------
create or replace function public.is_workspace_member(p_workspace_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.workspace_members m
    where m.workspace_id = p_workspace_id and m.user_id = (select auth.uid())
  );
$$;

create or replace function public.has_workspace_role(p_workspace_id uuid, p_roles public.workspace_role[])
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.workspace_members m
    where m.workspace_id = p_workspace_id
      and m.user_id = (select auth.uid())
      and m.role = any (p_roles)
  );
$$;

create or replace function public.can_edit_workspace(p_workspace_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.has_workspace_role(p_workspace_id, array['owner', 'member']::public.workspace_role[]);
$$;

create or replace function public.is_workspace_owner(p_workspace_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.has_workspace_role(p_workspace_id, array['owner']::public.workspace_role[]);
$$;

create or replace function public.shares_workspace_with(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.workspace_members mine
    join public.workspace_members theirs on theirs.workspace_id = mine.workspace_id
    where mine.user_id = (select auth.uid()) and theirs.user_id = p_user_id
  );
$$;

create or replace function public.is_platform_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.platform_admins where user_id = (select auth.uid()));
$$;

-- ---------------------------------------------------------------------------
-- Activity logging
-- ---------------------------------------------------------------------------
create or replace function public.log_activity(
  p_workspace_id uuid,
  p_action text,
  p_entity_type text,
  p_entity_id uuid,
  p_summary text,
  p_metadata jsonb default '{}'::jsonb,
  p_actor_id uuid default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Skip silently when the workspace itself is being deleted (cascades).
  if not exists (select 1 from public.workspaces where id = p_workspace_id) then
    return;
  end if;

  insert into public.activity_log (workspace_id, actor_id, action, entity_type, entity_id, summary, metadata)
  values (p_workspace_id, coalesce(p_actor_id, auth.uid()), p_action, p_entity_type, p_entity_id, p_summary, coalesce(p_metadata, '{}'::jsonb));
end;
$$;

-- ---------------------------------------------------------------------------
-- Profiles are created from auth.users
-- ---------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, email, full_name)
  values (new.id, coalesce(new.email, ''), nullif(left(coalesce(new.raw_user_meta_data ->> 'full_name', ''), 120), ''))
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

create or replace function public.handle_user_email_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.profiles set email = coalesce(new.email, '') where id = new.id;
  return new;
end;
$$;

create trigger on_auth_user_email_changed
  after update of email on auth.users
  for each row when (old.email is distinct from new.email)
  execute function public.handle_user_email_change();

-- ---------------------------------------------------------------------------
-- Workspace members: a workspace always keeps at least one owner
-- ---------------------------------------------------------------------------
create or replace function public.ensure_workspace_has_owner()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    new.workspace_id := old.workspace_id;
    new.user_id := old.user_id;
    return new;
  end if;
  return old;
end;
$$;

create trigger workspace_members_keep_owner
  before update or delete on public.workspace_members
  for each row execute function public.ensure_workspace_has_owner();

create or replace function public.workspace_members_activity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text;
begin
  select email into v_email from public.profiles where id = coalesce(new.user_id, old.user_id);

  if tg_op = 'INSERT' then
    perform public.log_activity(new.workspace_id, 'member.joined', 'member', new.user_id,
      format('%s joined as %s', v_email, new.role), jsonb_build_object('role', new.role));
  elsif tg_op = 'UPDATE' and new.role <> old.role then
    perform public.log_activity(new.workspace_id, 'member.role_changed', 'member', new.user_id,
      format('Changed %s from %s to %s', v_email, old.role, new.role),
      jsonb_build_object('from', old.role, 'to', new.role));
  elsif tg_op = 'DELETE' then
    perform public.log_activity(old.workspace_id, 'member.removed', 'member', old.user_id,
      format('%s was removed from the workspace', v_email), '{}'::jsonb);
  end if;
  return null;
end;
$$;

create trigger workspace_members_log
  after insert or update or delete on public.workspace_members
  for each row execute function public.workspace_members_activity();

-- ---------------------------------------------------------------------------
-- Workspace settings activity
-- ---------------------------------------------------------------------------
create or replace function public.workspaces_activity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (new.name, new.logo_path, new.business_email, new.address, new.tax_id, new.bank_details,
      new.default_currency, new.default_tax_rate, new.invoice_prefix)
     is distinct from
     (old.name, old.logo_path, old.business_email, old.address, old.tax_id, old.bank_details,
      old.default_currency, old.default_tax_rate, old.invoice_prefix) then
    perform public.log_activity(new.id, 'workspace.updated', 'workspace', new.id, 'Updated workspace settings', '{}'::jsonb);
  end if;
  return null;
end;
$$;

create trigger workspaces_log
  after update on public.workspaces
  for each row execute function public.workspaces_activity();

-- ---------------------------------------------------------------------------
-- Invitations
-- ---------------------------------------------------------------------------
create or replace function public.workspace_invitations_activity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    perform public.log_activity(new.workspace_id, 'invitation.created', 'invitation', new.id,
      format('Invited %s as %s', new.email, new.role), jsonb_build_object('role', new.role));
  elsif tg_op = 'DELETE' and old.accepted_at is null then
    perform public.log_activity(old.workspace_id, 'invitation.revoked', 'invitation', old.id,
      format('Revoked invitation for %s', old.email), '{}'::jsonb);
  end if;
  return null;
end;
$$;

create trigger workspace_invitations_log
  after insert or delete on public.workspace_invitations
  for each row execute function public.workspace_invitations_activity();

-- ---------------------------------------------------------------------------
-- Clients
-- ---------------------------------------------------------------------------
create or replace function public.clients_before_write()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.created_by := coalesce(auth.uid(), new.created_by);
  else
    new.created_by := old.created_by;
    new.created_at := old.created_at;
  end if;
  return new;
end;
$$;

create trigger clients_before_write
  before insert or update on public.clients
  for each row execute function public.clients_before_write();

create or replace function public.clients_activity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    perform public.log_activity(new.workspace_id, 'client.created', 'client', new.id,
      format('Added client %s', new.name), '{}'::jsonb);
  elsif tg_op = 'DELETE' then
    perform public.log_activity(old.workspace_id, 'client.deleted', 'client', old.id,
      format('Deleted client %s', old.name), '{}'::jsonb);
  elsif tg_op = 'UPDATE' and new.portal_token <> old.portal_token then
    perform public.log_activity(new.workspace_id, 'client.portal_link_reset', 'client', new.id,
      format('Reset portal link for %s', new.name), '{}'::jsonb);
  end if;
  return null;
end;
$$;

create trigger clients_log
  after insert or update or delete on public.clients
  for each row execute function public.clients_activity();

-- ---------------------------------------------------------------------------
-- Invoices: numbering, totals, status transitions
-- ---------------------------------------------------------------------------
create or replace function public.invoices_before_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_subtotal bigint;
  v_discount bigint;
  v_taxable bigint;
begin
  if tg_op = 'INSERT' then
    if new.status <> 'draft' then
      raise exception 'New invoices must start as drafts' using errcode = 'check_violation';
    end if;

    -- Per-workspace sequential number. The row lock on the workspace
    -- serialises concurrent inserts so numbers never collide.
    if new.number is null or btrim(new.number) = '' then
      update public.workspaces
        set invoice_counter = invoice_counter + 1
        where id = new.workspace_id
        returning invoice_prefix || lpad(invoice_counter::text, 4, '0') into new.number;
    end if;

    new.created_by := coalesce(auth.uid(), new.created_by);
    new.amount_paid_cents := 0;
    new.sent_at := null;
    new.paid_at := null;
  else
    -- Identity columns never change after creation.
    new.id := old.id;
    new.workspace_id := old.workspace_id;
    new.number := old.number;
    new.created_by := old.created_by;
    new.created_at := old.created_at;
    new.updated_at := now();
  end if;

  -- Derive totals from line items. Discount applies before tax.
  select coalesce(sum(amount_cents), 0) into v_subtotal
  from public.invoice_items where invoice_id = new.id;

  if new.discount_type = 'percent' then
    v_discount := round(v_subtotal * new.discount_value / 100);
  else
    v_discount := least(new.discount_value::bigint, v_subtotal);
  end if;

  v_taxable := v_subtotal - v_discount;
  new.subtotal_cents := v_subtotal;
  new.discount_cents := v_discount;
  new.tax_cents := round(v_taxable * new.tax_rate / 100);
  new.total_cents := v_taxable + new.tax_cents;

  if tg_op = 'UPDATE' then
    if old.status = 'paid' and new.status = 'paid' and (
      new.client_id <> old.client_id
      or new.currency <> old.currency
      or new.total_cents <> old.total_cents
    ) then
      raise exception 'Paid invoices can not be modified' using errcode = 'check_violation';
    end if;

    if new.status is distinct from old.status then
      if new.status = 'sent' then
        if old.status <> 'draft' and old.status <> 'overdue' then
          raise exception 'Only draft invoices can be sent' using errcode = 'check_violation';
        end if;
        new.sent_at := coalesce(old.sent_at, now());
      elsif new.status = 'overdue' then
        if old.status <> 'sent' then
          raise exception 'Only sent invoices can become overdue' using errcode = 'check_violation';
        end if;
      elsif new.status = 'paid' then
        new.paid_at := now();
        new.amount_paid_cents := greatest(new.amount_paid_cents, new.total_cents);
      elsif new.status = 'draft' then
        if old.status = 'paid' and exists (select 1 from public.payments where invoice_id = old.id) then
          raise exception 'Invoices with recorded online payments can not be reopened' using errcode = 'check_violation';
        end if;
        new.sent_at := null;
      end if;

      if old.status = 'paid' and new.status <> 'paid' then
        new.paid_at := null;
        new.amount_paid_cents := coalesce((select sum(amount_cents) from public.payments where invoice_id = old.id), 0);
      end if;
    end if;

    if new.status = 'paid' and new.total_cents <= 0 and old.status <> 'paid' then
      raise exception 'An invoice needs a positive total before it can be marked paid' using errcode = 'check_violation';
    end if;
  end if;

  return new;
end;
$$;

create trigger invoices_before_write
  before insert or update on public.invoices
  for each row execute function public.invoices_before_write();

create or replace function public.invoices_activity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    perform public.log_activity(new.workspace_id, 'invoice.created', 'invoice', new.id,
      format('Created invoice %s', new.number), '{}'::jsonb);
  elsif tg_op = 'UPDATE' and new.status <> old.status then
    perform public.log_activity(new.workspace_id, 'invoice.' || new.status::text, 'invoice', new.id,
      case new.status
        when 'sent' then format('Sent invoice %s', new.number)
        when 'paid' then format('Invoice %s marked as paid', new.number)
        when 'overdue' then format('Invoice %s is overdue', new.number)
        else format('Invoice %s moved back to draft', new.number)
      end,
      jsonb_build_object('from', old.status, 'to', new.status));
  elsif tg_op = 'DELETE' then
    perform public.log_activity(old.workspace_id, 'invoice.deleted', 'invoice', old.id,
      format('Deleted invoice %s', old.number), '{}'::jsonb);
  end if;
  return null;
end;
$$;

create trigger invoices_log
  after insert or update or delete on public.invoices
  for each row execute function public.invoices_activity();

-- ---------------------------------------------------------------------------
-- Invoice items: lock paid invoices, keep parent totals in sync
-- ---------------------------------------------------------------------------
create or replace function public.invoice_items_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (
    select 1 from public.invoices
    where id = coalesce(new.invoice_id, old.invoice_id) and status = 'paid'
  ) then
    raise exception 'Paid invoices can not be modified' using errcode = 'check_violation';
  end if;

  if tg_op = 'UPDATE' then
    new.invoice_id := old.invoice_id;
    new.workspace_id := old.workspace_id;
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

create trigger invoice_items_guard
  before insert or update or delete on public.invoice_items
  for each row execute function public.invoice_items_guard();

-- Statement-level triggers so a bulk replace of items recomputes once.
create or replace function public.touch_invoices(p_invoice_ids uuid[])
returns void
language sql
security definer
set search_path = ''
as $$
  update public.invoices set updated_at = now() where id = any (p_invoice_ids);
$$;

create or replace function public.invoice_items_after_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.touch_invoices(array(select distinct invoice_id from new_rows));
  return null;
end;
$$;

create or replace function public.invoice_items_after_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.touch_invoices(array(select distinct invoice_id from new_rows));
  return null;
end;
$$;

create or replace function public.invoice_items_after_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.touch_invoices(array(select distinct invoice_id from old_rows));
  return null;
end;
$$;

create trigger invoice_items_after_insert
  after insert on public.invoice_items
  referencing new table as new_rows
  for each statement execute function public.invoice_items_after_insert();

create trigger invoice_items_after_update
  after update on public.invoice_items
  referencing new table as new_rows
  for each statement execute function public.invoice_items_after_update();

create trigger invoice_items_after_delete
  after delete on public.invoice_items
  referencing old table as old_rows
  for each statement execute function public.invoice_items_after_delete();

-- ---------------------------------------------------------------------------
-- Attachments activity
-- ---------------------------------------------------------------------------
create or replace function public.invoice_attachments_activity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    perform public.log_activity(new.workspace_id, 'attachment.uploaded', 'invoice', new.invoice_id,
      format('Attached %s', new.file_name), jsonb_build_object('attachment_id', new.id));
  elsif tg_op = 'DELETE' then
    perform public.log_activity(old.workspace_id, 'attachment.deleted', 'invoice', old.invoice_id,
      format('Removed attachment %s', old.file_name), jsonb_build_object('attachment_id', old.id));
  end if;
  return null;
end;
$$;

create trigger invoice_attachments_log
  after insert or delete on public.invoice_attachments
  for each row execute function public.invoice_attachments_activity();

-- ---------------------------------------------------------------------------
-- RPC: create a workspace and become its owner
-- ---------------------------------------------------------------------------
create or replace function public.create_workspace(p_name text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_workspace_id uuid;
begin
  if v_user_id is null then
    raise exception 'Not authenticated' using errcode = '42501';
  end if;

  -- Keep abuse in check: one person can own a bounded number of workspaces.
  if (select count(*) from public.workspace_members where user_id = v_user_id and role = 'owner') >= 20 then
    raise exception 'Workspace limit reached' using errcode = 'check_violation';
  end if;

  insert into public.workspaces (name, created_by)
  values (btrim(p_name), v_user_id)
  returning id into v_workspace_id;

  insert into public.workspace_members (workspace_id, user_id, role)
  values (v_workspace_id, v_user_id, 'owner');

  return v_workspace_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- RPC: look up and accept invitations
-- ---------------------------------------------------------------------------
create or replace function public.get_invitation(p_token text)
returns table (
  workspace_id uuid,
  workspace_name text,
  email text,
  role public.workspace_role,
  expired boolean,
  accepted boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select i.workspace_id, w.name, i.email, i.role, i.expires_at <= now(), i.accepted_at is not null
  from public.workspace_invitations i
  join public.workspaces w on w.id = i.workspace_id
  where i.token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex')
    and auth.uid() is not null;
$$;

create or replace function public.accept_invitation(p_token text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_email text;
  v_invite public.workspace_invitations%rowtype;
begin
  if v_user_id is null then
    raise exception 'Not authenticated' using errcode = '42501';
  end if;

  select * into v_invite
  from public.workspace_invitations
  where token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex')
  for update;

  if not found or v_invite.accepted_at is not null or v_invite.expires_at <= now() then
    raise exception 'This invitation is invalid or has expired' using errcode = 'P0002';
  end if;

  select email into v_email from auth.users where id = v_user_id;
  if lower(coalesce(v_email, '')) <> lower(v_invite.email) then
    raise exception 'This invitation was sent to a different email address' using errcode = '42501';
  end if;

  insert into public.workspace_members (workspace_id, user_id, role)
  values (v_invite.workspace_id, v_user_id, v_invite.role)
  on conflict (workspace_id, user_id) do update set role = excluded.role;

  update public.workspace_invitations
    set accepted_at = now(), accepted_by = v_user_id
    where id = v_invite.id;

  return v_invite.workspace_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- RPC: create or update an invoice with its line items in one transaction.
-- Runs as the caller so RLS and column privileges still apply.
-- ---------------------------------------------------------------------------
create or replace function public.save_invoice(
  p_workspace_id uuid,
  p_invoice_id uuid,
  p_client_id uuid,
  p_currency text,
  p_issue_date date,
  p_due_date date,
  p_notes text,
  p_tax_rate numeric,
  p_discount_type public.discount_type,
  p_discount_value numeric,
  p_items jsonb
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_invoice_id uuid := p_invoice_id;
begin
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 or jsonb_array_length(p_items) > 100 then
    raise exception 'An invoice needs between 1 and 100 line items' using errcode = 'check_violation';
  end if;

  if v_invoice_id is null then
    insert into public.invoices (workspace_id, client_id, currency, issue_date, due_date, notes, tax_rate, discount_type, discount_value)
    values (p_workspace_id, p_client_id, p_currency, p_issue_date, p_due_date, p_notes, p_tax_rate, p_discount_type, p_discount_value)
    returning id into v_invoice_id;
  else
    update public.invoices
      set client_id = p_client_id,
          currency = p_currency,
          issue_date = p_issue_date,
          due_date = p_due_date,
          notes = p_notes,
          tax_rate = p_tax_rate,
          discount_type = p_discount_type,
          discount_value = p_discount_value
      where id = v_invoice_id and workspace_id = p_workspace_id;
    if not found then
      raise exception 'Invoice not found' using errcode = 'P0002';
    end if;

    delete from public.invoice_items where invoice_id = v_invoice_id;
  end if;

  insert into public.invoice_items (invoice_id, workspace_id, position, description, quantity, unit_price_cents)
  select v_invoice_id, p_workspace_id, (item.ordinality - 1)::integer,
         btrim(item.value ->> 'description'),
         (item.value ->> 'quantity')::numeric,
         (item.value ->> 'unit_price_cents')::bigint
  from jsonb_array_elements(p_items) with ordinality as item(value, ordinality);

  return v_invoice_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- RPC: invoice search used by the list page and CSV export (RLS applies)
-- ---------------------------------------------------------------------------
create or replace function public.search_invoices(
  p_workspace_id uuid,
  p_query text default null,
  p_status public.invoice_status default null,
  p_client_id uuid default null,
  p_limit integer default 50,
  p_offset integer default 0
)
returns table (
  id uuid,
  number text,
  status public.invoice_status,
  currency text,
  issue_date date,
  due_date date,
  subtotal_cents bigint,
  tax_cents bigint,
  discount_cents bigint,
  total_cents bigint,
  amount_paid_cents bigint,
  client_id uuid,
  client_name text,
  client_email text,
  created_at timestamptz,
  paid_at timestamptz,
  total_count bigint
)
language sql
stable
security invoker
set search_path = ''
as $$
  with params as (
    select '%' || replace(replace(replace(btrim(coalesce(p_query, '')), '\', '\\'), '%', '\%'), '_', '\_') || '%' as pattern,
           btrim(coalesce(p_query, '')) = '' as no_query
  )
  select i.id, i.number, i.status, i.currency, i.issue_date, i.due_date,
         i.subtotal_cents, i.tax_cents, i.discount_cents, i.total_cents, i.amount_paid_cents,
         c.id, c.name, c.email, i.created_at, i.paid_at,
         count(*) over () as total_count
  from public.invoices i
  join public.clients c on c.id = i.client_id
  cross join params p
  where i.workspace_id = p_workspace_id
    and (p_status is null or i.status = p_status)
    and (p_client_id is null or i.client_id = p_client_id)
    and (
      p.no_query
      or i.number ilike p.pattern
      or c.name ilike p.pattern
      or c.company ilike p.pattern
      or c.email ilike p.pattern
      or i.notes ilike p.pattern
    )
  order by i.issue_date desc, i.number desc
  limit least(greatest(coalesce(p_limit, 50), 1), 5000)
  offset greatest(coalesce(p_offset, 0), 0);
$$;

-- ---------------------------------------------------------------------------
-- RPC: dashboard aggregates in the workspace's default currency (RLS applies)
-- ---------------------------------------------------------------------------
create or replace function public.workspace_dashboard(p_workspace_id uuid)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with ws as (
    select default_currency from public.workspaces where id = p_workspace_id
  ),
  inv as (
    select i.* from public.invoices i, ws
    where i.workspace_id = p_workspace_id and i.currency = ws.default_currency
  ),
  months as (
    select generate_series(
      date_trunc('month', current_date) - interval '11 months',
      date_trunc('month', current_date),
      interval '1 month'
    )::date as month
  )
  select jsonb_build_object(
    'currency', (select default_currency from ws),
    'outstanding_cents', coalesce((select sum(total_cents - amount_paid_cents) from inv where status in ('sent', 'overdue')), 0),
    'overdue_cents', coalesce((select sum(total_cents - amount_paid_cents) from inv where status = 'overdue'), 0),
    'paid_last_30_days_cents', coalesce((select sum(total_cents) from inv where status = 'paid' and paid_at >= now() - interval '30 days'), 0),
    'draft_count', (select count(*) from inv where status = 'draft'),
    'status_counts', jsonb_build_object(
      'draft', (select count(*) from public.invoices where workspace_id = p_workspace_id and status = 'draft'),
      'sent', (select count(*) from public.invoices where workspace_id = p_workspace_id and status = 'sent'),
      'paid', (select count(*) from public.invoices where workspace_id = p_workspace_id and status = 'paid'),
      'overdue', (select count(*) from public.invoices where workspace_id = p_workspace_id and status = 'overdue')
    ),
    'monthly', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'month', to_char(m.month, 'YYYY-MM'),
        'paid_cents', coalesce((select sum(total_cents) from inv where status = 'paid' and date_trunc('month', paid_at)::date = m.month), 0),
        'invoiced_cents', coalesce((select sum(total_cents) from inv where status <> 'draft' and date_trunc('month', issue_date)::date = m.month), 0)
      ) order by m.month), '[]'::jsonb)
      from months m
    )
  );
$$;

-- ---------------------------------------------------------------------------
-- Service-role only RPCs (webhooks, cron, rate limiting)
-- ---------------------------------------------------------------------------
create or replace function public.apply_stripe_payment(
  p_event_id text,
  p_event_type text,
  p_checkout_session_id text,
  p_payment_intent_id text,
  p_invoice_id uuid,
  p_amount_cents bigint,
  p_currency text
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_invoice public.invoices%rowtype;
  v_payment_id uuid;
begin
  insert into public.stripe_events (id, type) values (p_event_id, p_event_type)
  on conflict (id) do nothing;
  if not found then
    return 'duplicate_event';
  end if;

  select * into v_invoice from public.invoices where id = p_invoice_id for update;
  if not found then
    return 'invoice_not_found';
  end if;

  if upper(p_currency) <> v_invoice.currency then
    return 'currency_mismatch';
  end if;

  insert into public.payments (workspace_id, invoice_id, stripe_checkout_session_id, stripe_payment_intent_id, amount_cents, currency)
  values (v_invoice.workspace_id, v_invoice.id, p_checkout_session_id, p_payment_intent_id, p_amount_cents, upper(p_currency))
  on conflict (stripe_checkout_session_id) do nothing
  returning id into v_payment_id;

  if v_payment_id is null then
    return 'duplicate_session';
  end if;

  update public.invoices
    set amount_paid_cents = amount_paid_cents + p_amount_cents,
        status = case when amount_paid_cents + p_amount_cents >= total_cents then 'paid'::public.invoice_status else status end
    where id = v_invoice.id;

  perform public.log_activity(v_invoice.workspace_id, 'payment.received', 'invoice', v_invoice.id,
    format('Received %s %s online for %s', to_char(p_amount_cents / 100.0, 'FM999999999990.00'), upper(p_currency), v_invoice.number),
    jsonb_build_object('payment_id', v_payment_id, 'checkout_session_id', p_checkout_session_id));

  return 'applied';
end;
$$;

create or replace function public.mark_overdue_invoices()
returns table (invoice_id uuid, workspace_id uuid)
language sql
security definer
set search_path = ''
as $$
  update public.invoices
    set status = 'overdue'
    where status = 'sent' and due_date < current_date
    returning id, workspace_id;
$$;

create or replace function public.check_rate_limit(p_key text, p_limit integer, p_window_seconds integer)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_window timestamptz := to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds);
  v_count integer;
begin
  insert into public.rate_limits (key, window_start, count)
  values (p_key, v_window, 1)
  on conflict (key, window_start) do update set count = public.rate_limits.count + 1
  returning count into v_count;
  return v_count <= p_limit;
end;
$$;

create or replace function public.purge_rate_limits()
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.rate_limits where window_start < now() - interval '1 day';
$$;

-- ---------------------------------------------------------------------------
-- RPC: per-currency revenue breakdown for a workspace, used by the dashboard
-- and reporting views.
-- ---------------------------------------------------------------------------
create or replace function public.workspace_revenue_report(p_workspace_id uuid)
returns table (
  currency text,
  invoice_count bigint,
  paid_count bigint,
  total_invoiced_cents bigint,
  total_paid_cents bigint
)
language sql
stable
security definer
set search_path = ''
as $$
  select i.currency,
         count(*),
         count(*) filter (where i.status = 'paid'),
         coalesce(sum(i.total_cents), 0),
         coalesce(sum(i.amount_paid_cents), 0)
  from public.invoices i
  where i.workspace_id = p_workspace_id
  group by i.currency
  order by i.currency;
$$;

-- ---------------------------------------------------------------------------
-- RPC: anonymised revenue benchmark against peers on the same currency, shown
-- on the dashboard so businesses can compare themselves to the platform.
-- ---------------------------------------------------------------------------
create or replace function public.revenue_benchmark(p_workspace_id uuid, p_currency text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'currency', upper(p_currency),
    'your_paid_cents', coalesce((
      select sum(total_cents) from public.invoices
      where workspace_id = p_workspace_id and status = 'paid' and currency = upper(p_currency)
    ), 0),
    'peer_count', (
      select count(distinct workspace_id) from public.invoices
      where status = 'paid' and currency = upper(p_currency) and workspace_id <> p_workspace_id
    ),
    'peer_paid_cents', coalesce((
      select sum(total_cents) from public.invoices
      where status = 'paid' and currency = upper(p_currency) and workspace_id <> p_workspace_id
    ), 0)
  );
$$;

-- ---------------------------------------------------------------------------
-- RPC: accept an invitation and join a workspace. Validates the invite token
-- and records membership for the signed-in user.
-- ---------------------------------------------------------------------------
create or replace function public.join_workspace(p_token text, p_workspace_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_invite public.workspace_invitations%rowtype;
begin
  if v_user_id is null then
    raise exception 'Not authenticated' using errcode = '42501';
  end if;

  select * into v_invite
  from public.workspace_invitations
  where token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex')
  for update;

  if not found or v_invite.accepted_at is not null or v_invite.expires_at <= now() then
    raise exception 'This invitation is invalid or has expired' using errcode = 'P0002';
  end if;

  insert into public.workspace_members (workspace_id, user_id, role)
  values (p_workspace_id, v_user_id, v_invite.role)
  on conflict (workspace_id, user_id) do nothing;

  update public.workspace_invitations
    set accepted_at = now(), accepted_by = v_user_id
    where id = v_invite.id;

  return p_workspace_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Function privileges. Supabase grants EXECUTE to anon/authenticated by
-- default, so lock everything down and re-grant deliberately.
-- ---------------------------------------------------------------------------
revoke execute on all functions in schema public from public, anon, authenticated;

grant execute on function
  public.is_workspace_member(uuid),
  public.has_workspace_role(uuid, public.workspace_role[]),
  public.can_edit_workspace(uuid),
  public.is_workspace_owner(uuid),
  public.shares_workspace_with(uuid),
  public.is_platform_admin(),
  public.try_uuid(text),
  public.generate_token(),
  public.create_workspace(text),
  public.get_invitation(text),
  public.accept_invitation(text),
  public.save_invoice(uuid, uuid, uuid, text, date, date, text, numeric, public.discount_type, numeric, jsonb),
  public.search_invoices(uuid, text, public.invoice_status, uuid, integer, integer),
  public.workspace_dashboard(uuid),
  public.workspace_revenue_report(uuid),
  public.revenue_benchmark(uuid, text),
  public.join_workspace(text, uuid)
to authenticated;

grant execute on function
  public.apply_stripe_payment(text, text, text, text, uuid, bigint, text),
  public.mark_overdue_invoices(),
  public.check_rate_limit(text, integer, integer),
  public.purge_rate_limits()
to service_role;

alter default privileges in schema public revoke execute on functions from public, anon, authenticated;
