-- Cross-tenant reporting for the platform admin dashboard. Service role only;
-- the app calls it after verifying the caller is in platform_admins.
create or replace function public.admin_workspace_overview(p_limit integer default 50)
returns table (
  id uuid,
  name text,
  default_currency text,
  created_at timestamptz,
  member_count bigint,
  invoice_count bigint,
  paid_count bigint
)
language sql
stable
security definer
set search_path = ''
as $$
  select w.id, w.name, w.default_currency, w.created_at,
         (select count(*) from public.workspace_members m where m.workspace_id = w.id),
         (select count(*) from public.invoices i where i.workspace_id = w.id),
         (select count(*) from public.invoices i where i.workspace_id = w.id and i.status = 'paid')
  from public.workspaces w
  order by w.created_at desc
  limit least(greatest(coalesce(p_limit, 50), 1), 500);
$$;

revoke execute on function public.admin_workspace_overview(integer) from public, anon, authenticated;
grant execute on function public.admin_workspace_overview(integer) to service_role;
