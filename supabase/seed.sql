-- Local development seed data. Everything here is fake.
--
-- Users (sign in with a magic link; locally the emails land in Mailpit at
-- http://localhost:54324):
--   alice@example.com  owner of Acme Design Studio
--   bob@example.com    member of Acme Design Studio, owner of Northwind Consulting
--   carol@example.com  viewer of Acme Design Studio
--   admin@example.com  platform admin (can open /admin), no workspaces

-- ---------------------------------------------------------------------------
-- Auth users
-- ---------------------------------------------------------------------------
insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, email_change, email_change_token_new, recovery_token
)
select
  '00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated', u.email, '', now(),
  '{"provider":"email","providers":["email"]}'::jsonb,
  jsonb_build_object('full_name', u.full_name), now(), now(),
  '', '', '', ''
from (values
  ('11111111-1111-4111-8111-111111111111'::uuid, 'alice@example.com', 'Alice Fakename'),
  ('22222222-2222-4222-8222-222222222222'::uuid, 'bob@example.com', 'Bob Placeholder'),
  ('33333333-3333-4333-8333-333333333333'::uuid, 'carol@example.com', 'Carol Sample'),
  ('44444444-4444-4444-8444-444444444444'::uuid, 'admin@example.com', 'Platform Admin')
) as u(id, email, full_name);

insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
select gen_random_uuid(), u.id, u.id::text,
       jsonb_build_object('sub', u.id::text, 'email', u.email, 'email_verified', true),
       'email', now(), now(), now()
from auth.users u
where u.email in ('alice@example.com', 'bob@example.com', 'carol@example.com', 'admin@example.com');

insert into public.platform_admins (user_id) values ('44444444-4444-4444-8444-444444444444');

-- ---------------------------------------------------------------------------
-- Workspaces and members
-- ---------------------------------------------------------------------------
insert into public.workspaces (id, name, created_by, business_email, address, tax_id, bank_details,
                               default_currency, default_tax_rate, invoice_prefix)
values
  ('aaaaaaaa-0000-4000-8000-000000000001', 'Acme Design Studio', '11111111-1111-4111-8111-111111111111',
   'billing@acme-design.example', E'100 Example Street\nSpringfield, ST 00000', 'US-00-0000000',
   E'Fake Bank of Nowhere\nAccount: 000000000\nRouting: 000000000', 'USD', 8.50, 'ACME-'),
  ('bbbbbbbb-0000-4000-8000-000000000002', 'Northwind Consulting', '22222222-2222-4222-8222-222222222222',
   'accounts@northwind.example', E'1 Placeholder Platz\n00000 Musterstadt', 'XX000000000',
   E'IBAN: XX00 0000 0000 0000 0000 00\nBIC: FAKEXXXX', 'EUR', 20.00, 'NW-');

insert into public.workspace_members (workspace_id, user_id, role) values
  ('aaaaaaaa-0000-4000-8000-000000000001', '11111111-1111-4111-8111-111111111111', 'owner'),
  ('aaaaaaaa-0000-4000-8000-000000000001', '22222222-2222-4222-8222-222222222222', 'member'),
  ('aaaaaaaa-0000-4000-8000-000000000001', '33333333-3333-4333-8333-333333333333', 'viewer'),
  ('bbbbbbbb-0000-4000-8000-000000000002', '22222222-2222-4222-8222-222222222222', 'owner');

-- ---------------------------------------------------------------------------
-- Clients (5)
-- ---------------------------------------------------------------------------
insert into public.clients (id, workspace_id, name, email, company, phone, address) values
  ('c0000000-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000001',
   'Gina Globex', 'gina@globex.example', 'Globex Corporation', '+1 555 0100', '42 Fictional Ave, Springfield'),
  ('c0000000-0000-4000-8000-000000000002', 'aaaaaaaa-0000-4000-8000-000000000001',
   'Ian Initech', 'ian@initech.example', 'Initech LLC', '+1 555 0101', '9 Cubicle Row, Austin'),
  ('c0000000-0000-4000-8000-000000000003', 'aaaaaaaa-0000-4000-8000-000000000001',
   'Uma Umbrella', 'uma@umbrella.example', 'Umbrella Health', '+1 555 0102', '7 Raccoon Rd, Midwest'),
  ('c0000000-0000-4000-8000-000000000004', 'bbbbbbbb-0000-4000-8000-000000000002',
   'Stefan Stark', 'stefan@stark-logistics.example', 'Stark Logistics GmbH', '+49 000 000000', 'Beispielweg 3, Hamburg'),
  ('c0000000-0000-4000-8000-000000000005', 'bbbbbbbb-0000-4000-8000-000000000002',
   'Wendy Wayne', 'wendy@wayne-retail.example', 'Wayne Retail BV', '+31 00 0000000', 'Voorbeeldstraat 5, Rotterdam');

-- ---------------------------------------------------------------------------
-- Invoices (15) with line items. New invoices must start as drafts, so each
-- one is created as a draft and then moved to its target status.
-- ---------------------------------------------------------------------------
do $$
declare
  rec record;
  v_invoice_id uuid;
begin
  for rec in
    select * from (values
      -- workspace, client, currency, tax, issue offset (days ago), terms (days), target status, items json
      ('aaaaaaaa-0000-4000-8000-000000000001'::uuid, 'c0000000-0000-4000-8000-000000000001'::uuid, 'USD', 8.50, 330, 30, 'paid',
       '[{"description":"Brand identity workshop","quantity":1,"unit_price_cents":250000},{"description":"Logo concepts (3 directions)","quantity":3,"unit_price_cents":60000}]'),
      ('aaaaaaaa-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-000000000002', 'USD', 8.50, 270, 30, 'paid',
       '[{"description":"Website UX audit","quantity":1,"unit_price_cents":180000}]'),
      ('aaaaaaaa-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-000000000003', 'USD', 8.50, 210, 14, 'paid',
       '[{"description":"Patient portal wireframes","quantity":24,"unit_price_cents":9500},{"description":"Usability testing sessions","quantity":5,"unit_price_cents":40000}]'),
      ('aaaaaaaa-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-000000000001', 'USD', 8.50, 150, 30, 'paid',
       '[{"description":"Marketing site design system","quantity":1,"unit_price_cents":420000}]'),
      ('aaaaaaaa-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-000000000002', 'USD', 8.50, 90, 30, 'paid',
       '[{"description":"Monthly design retainer","quantity":1,"unit_price_cents":300000},{"description":"Additional illustration hours","quantity":6.5,"unit_price_cents":11000}]'),
      ('aaaaaaaa-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-000000000003', 'USD', 8.50, 45, 14, 'overdue',
       '[{"description":"Accessibility review (WCAG 2.2)","quantity":1,"unit_price_cents":220000}]'),
      ('aaaaaaaa-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-000000000001', 'USD', 8.50, 20, 30, 'sent',
       '[{"description":"Monthly design retainer","quantity":1,"unit_price_cents":300000}]'),
      ('aaaaaaaa-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-000000000002', 'USD', 8.50, 5, 30, 'sent',
       '[{"description":"Pitch deck redesign","quantity":18,"unit_price_cents":12500}]'),
      ('aaaaaaaa-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-000000000003', 'USD', 8.50, 1, 30, 'draft',
       '[{"description":"Icon set (40 icons)","quantity":40,"unit_price_cents":4500}]'),
      ('bbbbbbbb-0000-4000-8000-000000000002', 'c0000000-0000-4000-8000-000000000004', 'EUR', 20.00, 240, 30, 'paid',
       '[{"description":"Supply chain process assessment","quantity":10,"unit_price_cents":95000}]'),
      ('bbbbbbbb-0000-4000-8000-000000000002', 'c0000000-0000-4000-8000-000000000005', 'EUR', 20.00, 180, 30, 'paid',
       '[{"description":"Retail expansion feasibility study","quantity":1,"unit_price_cents":650000}]'),
      ('bbbbbbbb-0000-4000-8000-000000000002', 'c0000000-0000-4000-8000-000000000004', 'EUR', 20.00, 120, 30, 'paid',
       '[{"description":"Warehouse routing optimisation","quantity":8,"unit_price_cents":110000},{"description":"Travel expenses","quantity":1,"unit_price_cents":43250}]'),
      ('bbbbbbbb-0000-4000-8000-000000000002', 'c0000000-0000-4000-8000-000000000005', 'EUR', 20.00, 60, 21, 'overdue',
       '[{"description":"Store layout workshop","quantity":2,"unit_price_cents":180000}]'),
      ('bbbbbbbb-0000-4000-8000-000000000002', 'c0000000-0000-4000-8000-000000000004', 'EUR', 20.00, 10, 30, 'sent',
       '[{"description":"Quarterly advisory retainer","quantity":1,"unit_price_cents":900000}]'),
      ('bbbbbbbb-0000-4000-8000-000000000002', 'c0000000-0000-4000-8000-000000000005', 'EUR', 20.00, 2, 30, 'draft',
       '[{"description":"Loyalty programme design","quantity":12,"unit_price_cents":85000}]')
    ) as t(workspace_id, client_id, currency, tax_rate, issued_days_ago, terms_days, target_status, items)
  loop
    insert into public.invoices (workspace_id, client_id, currency, issue_date, due_date, notes, tax_rate, discount_type, discount_value)
    values (
      rec.workspace_id, rec.client_id, rec.currency,
      current_date - rec.issued_days_ago,
      current_date - rec.issued_days_ago + rec.terms_days,
      'Thank you for your business. Payment is due within ' || rec.terms_days || ' days.',
      rec.tax_rate, 'fixed', 0
    )
    returning id into v_invoice_id;

    insert into public.invoice_items (invoice_id, workspace_id, position, description, quantity, unit_price_cents)
    select v_invoice_id, rec.workspace_id, (item.ordinality - 1)::int,
           item.value ->> 'description', (item.value ->> 'quantity')::numeric, (item.value ->> 'unit_price_cents')::bigint
    from jsonb_array_elements(rec.items::jsonb) with ordinality as item(value, ordinality);

    if rec.target_status in ('sent', 'overdue', 'paid') then
      update public.invoices set status = 'sent' where id = v_invoice_id;
      update public.invoices set sent_at = (current_date - rec.issued_days_ago)::timestamptz where id = v_invoice_id;
    end if;
    if rec.target_status = 'overdue' then
      update public.invoices set status = 'overdue' where id = v_invoice_id;
    end if;
    if rec.target_status = 'paid' then
      update public.invoices set status = 'paid' where id = v_invoice_id;
      -- Backdate payment so dashboard charts have history.
      update public.invoices
        set paid_at = (current_date - rec.issued_days_ago + least(rec.terms_days, 20))::timestamptz
        where id = v_invoice_id;
    end if;
  end loop;
end;
$$;

-- Activity timestamps follow the backdated invoices so the log reads naturally.
update public.activity_log a
set created_at = coalesce(
  case a.action
    when 'invoice.paid' then i.paid_at
    when 'invoice.sent' then i.sent_at
    else i.issue_date::timestamptz
  end, a.created_at)
from public.invoices i
where a.entity_type = 'invoice' and a.entity_id = i.id;
