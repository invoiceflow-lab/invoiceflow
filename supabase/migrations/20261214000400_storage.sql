-- Private storage buckets. Objects are laid out as
--   attachments/<workspace_id>/<invoice_id>/<uuid>-<file name>
--   logos/<workspace_id>/<uuid>.<ext>
-- Browsers never get direct bucket access; the app issues short-lived signed
-- URLs after checking permissions. SVG is excluded on purpose (script risk).

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('attachments', 'attachments', true, 10485760, array['application/pdf', 'image/png', 'image/jpeg', 'image/webp']),
  ('logos', 'logos', true, 2097152, array['image/png', 'image/jpeg'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

create policy "Members can read invoice attachments"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'attachments'
    and public.is_workspace_member(public.try_uuid((storage.foldername(name))[1]))
  );

create policy "Editors can upload invoice attachments"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'attachments'
    and public.can_edit_workspace(public.try_uuid((storage.foldername(name))[1]))
    -- second segment must be an invoice of that same workspace
    and exists (
      select 1 from public.invoices i
      where i.id = public.try_uuid((storage.foldername(name))[2])
        and i.workspace_id = public.try_uuid((storage.foldername(name))[1])
    )
  );

create policy "Editors can delete invoice attachments"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'attachments'
    and public.can_edit_workspace(public.try_uuid((storage.foldername(name))[1]))
  );

create policy "Members can read workspace logos"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'logos'
    and public.is_workspace_member(public.try_uuid((storage.foldername(name))[1]))
  );

create policy "Owners can upload workspace logos"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'logos'
    and public.is_workspace_owner(public.try_uuid((storage.foldername(name))[1]))
  );

create policy "Owners can delete workspace logos"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'logos'
    and public.is_workspace_owner(public.try_uuid((storage.foldername(name))[1]))
  );
