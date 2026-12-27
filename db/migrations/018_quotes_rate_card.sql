-- 018: Quotation system. Rate card + menus (admin-only), per-lead quotes with versions,
-- client share links (read-only, no base rates), business details for the quote header.
-- Only the platform owner and superadmins can see or change rates and quotes.

create table if not exists public.quote_rate_items (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  kind text not null default 'service' check (kind in ('service', 'menu')),
  category text not null,
  name text not null,
  unit text not null default 'Event',
  rate numeric(12,2) not null default 0 check (rate >= 0),
  low numeric(12,2),
  high numeric(12,2),
  source text,
  notes text,
  form_service text,
  tier text check (tier is null or tier in ('small', 'medium', 'large')),
  meal text,
  food_type text,
  dishes text,
  sort integer not null default 0,
  active boolean not null default true,
  updated_at timestamptz not null default now(),
  unique (organization_id, kind, name)
);
create index if not exists idx_quote_rate_items_org on public.quote_rate_items(organization_id, sort);

create table if not exists public.quote_settings (
  organization_id uuid primary key references public.organizations(id) on delete cascade,
  business jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create table if not exists public.lead_quotes (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null unique references public.leads(id) on delete cascade,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  version integer not null default 1,
  items jsonb not null default '[]'::jsonb,
  options jsonb not null default '{}'::jsonb,
  template text not null default 'royal',
  subtotal numeric(14,2) not null default 0,
  total numeric(14,2) not null default 0,
  share_token text unique,
  status text not null default 'draft' check (status in ('draft', 'sent')),
  sent_at timestamptz,
  created_by uuid,
  updated_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.lead_quote_history (
  id bigint generated always as identity primary key,
  quote_id uuid not null references public.lead_quotes(id) on delete cascade,
  version integer not null,
  snapshot jsonb not null,
  created_by uuid,
  created_at timestamptz not null default now()
);

alter table public.quote_rate_items enable row level security;
alter table public.quote_settings enable row level security;
alter table public.lead_quotes enable row level security;
alter table public.lead_quote_history enable row level security;
-- No policies: every read and write goes through the functions below.
revoke all on public.quote_rate_items, public.quote_settings, public.lead_quotes, public.lead_quote_history from anon, authenticated;

alter table public.lead_activity drop constraint if exists lead_activity_kind_check;
alter table public.lead_activity
  add constraint lead_activity_kind_check
  check (kind in ('created', 'status_change', 'whatsapp', 'note', 'call', 'deleted', 'restored', 'client_edit', 'edit_link', 'quote'));

create or replace function public.quote_can_manage()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.is_platform_owner_auth() or public.has_role_auth(array['superadmin']::public.app_role[]);
$$;

create or replace function public.quote_org_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select case
    when public.is_platform_owner_auth() then
      (select o.id from public.organizations o where o.name = 'MAXX Events'
       order by (select count(*) from public.leads l where l.organization_id = o.id) desc, o.created_at limit 1)
    else public.current_auth_organization_id()
  end;
$$;

revoke all on function public.quote_can_manage() from public;
revoke all on function public.quote_org_id() from public;
grant execute on function public.quote_can_manage() to authenticated;

-- Rate card, menus and business details for the quote builder.
create or replace function public.admin_quote_rate_card()
returns json
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_org uuid;
begin
  if not public.quote_can_manage() then raise exception 'not_allowed'; end if;
  v_org := public.quote_org_id();
  return json_build_object(
    'items', coalesce((select json_agg(row_to_json(r) order by r.sort, r.name)
                       from public.quote_rate_items r where r.organization_id = v_org), '[]'::json),
    'business', coalesce((select s.business from public.quote_settings s where s.organization_id = v_org), '{}'::jsonb)
  );
end;
$$;

-- Bulk save of rate items: each entry with an id updates it, without one adds it.
create or replace function public.admin_quote_save_rates(p_items jsonb)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_org uuid;
  e jsonb;
  n integer := 0;
begin
  if not public.quote_can_manage() then raise exception 'not_allowed'; end if;
  v_org := public.quote_org_id();
  if jsonb_typeof(p_items) <> 'array' then raise exception 'invalid_items'; end if;
  for e in select * from jsonb_array_elements(p_items) loop
    if nullif(trim(coalesce(e->>'name', '')), '') is null then raise exception 'invalid_name'; end if;
    if e ? 'id' and nullif(e->>'id', '') is not null then
      update public.quote_rate_items set
        category = left(coalesce(nullif(trim(e->>'category'), ''), category), 80),
        name = left(trim(e->>'name'), 160),
        unit = left(coalesce(nullif(trim(e->>'unit'), ''), unit), 40),
        rate = greatest(coalesce((e->>'rate')::numeric, rate), 0),
        low = case when e ? 'low' then nullif(e->>'low', '')::numeric else low end,
        high = case when e ? 'high' then nullif(e->>'high', '')::numeric else high end,
        notes = case when e ? 'notes' then left(nullif(trim(e->>'notes'), ''), 300) else notes end,
        dishes = case when e ? 'dishes' then left(nullif(trim(e->>'dishes'), ''), 2000) else dishes end,
        active = coalesce((e->>'active')::boolean, active),
        updated_at = now()
      where id = (e->>'id')::uuid and organization_id = v_org;
    else
      insert into public.quote_rate_items (organization_id, kind, category, name, unit, rate, low, high, notes, dishes, meal, food_type, sort)
      values (v_org,
              case when e->>'kind' = 'menu' then 'menu' else 'service' end,
              left(coalesce(nullif(trim(e->>'category'), ''), 'Other'), 80),
              left(trim(e->>'name'), 160),
              left(coalesce(nullif(trim(e->>'unit'), ''), 'Event'), 40),
              greatest(coalesce((e->>'rate')::numeric, 0), 0),
              nullif(e->>'low', '')::numeric, nullif(e->>'high', '')::numeric,
              left(nullif(trim(e->>'notes'), ''), 300),
              left(nullif(trim(e->>'dishes'), ''), 2000),
              nullif(trim(e->>'meal'), ''), nullif(trim(e->>'food_type'), ''),
              coalesce((select max(sort) from public.quote_rate_items where organization_id = v_org), 0) + 10);
    end if;
    n := n + 1;
  end loop;
  return n;
end;
$$;

create or replace function public.admin_quote_save_business(p_business jsonb)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_org uuid;
begin
  if not public.quote_can_manage() then raise exception 'not_allowed'; end if;
  if jsonb_typeof(p_business) <> 'object' then raise exception 'invalid_business'; end if;
  if length(p_business::text) > 20000 then raise exception 'too_large'; end if;
  v_org := public.quote_org_id();
  insert into public.quote_settings (organization_id, business, updated_at)
  values (v_org, p_business, now())
  on conflict (organization_id) do update set business = excluded.business, updated_at = now();
  return p_business::json;
end;
$$;

-- One lead with its quote (null when none is saved yet).
create or replace function public.admin_get_lead_quote(p_lead_id uuid)
returns json
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_lead public.leads;
  v_quote public.lead_quotes;
begin
  if not public.quote_can_manage() then raise exception 'not_allowed'; end if;
  select * into v_lead from public.leads where id = p_lead_id;
  if v_lead.id is null then raise exception 'lead_not_found'; end if;
  if not public.is_platform_owner_auth() and v_lead.organization_id is distinct from public.current_auth_organization_id() then
    raise exception 'not_allowed';
  end if;
  select * into v_quote from public.lead_quotes where lead_id = v_lead.id;
  return json_build_object(
    'lead', row_to_json(v_lead),
    'quote', case when v_quote.id is null then null else row_to_json(v_quote) end
  );
end;
$$;

-- Saves the quote as a new version. p_send marks it sent (and the lead as Quoted).
create or replace function public.admin_save_lead_quote(p_lead_id uuid, p_quote jsonb, p_send boolean default false)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_lead public.leads;
  v_quote public.lead_quotes;
  v_items jsonb;
  v_email text;
begin
  if not public.quote_can_manage() then raise exception 'not_allowed'; end if;
  select * into v_lead from public.leads where id = p_lead_id for update;
  if v_lead.id is null then raise exception 'lead_not_found'; end if;
  if not public.is_platform_owner_auth() and v_lead.organization_id is distinct from public.current_auth_organization_id() then
    raise exception 'not_allowed';
  end if;
  if v_lead.deleted_at is not null then raise exception 'lead_deleted'; end if;
  v_items := case when jsonb_typeof(p_quote->'items') = 'array' then p_quote->'items' else '[]'::jsonb end;
  if jsonb_array_length(v_items) > 400 or length(p_quote::text) > 200000 then raise exception 'too_large'; end if;

  select * into v_quote from public.lead_quotes where lead_id = v_lead.id for update;
  if v_quote.id is null then
    insert into public.lead_quotes (lead_id, organization_id, items, options, template, subtotal, total,
                                    share_token, created_by, updated_by)
    values (v_lead.id, v_lead.organization_id, v_items,
            coalesce(case when jsonb_typeof(p_quote->'options') = 'object' then p_quote->'options' end, '{}'::jsonb),
            left(coalesce(nullif(p_quote->>'template', ''), 'royal'), 30),
            coalesce((p_quote->>'subtotal')::numeric, 0), coalesce((p_quote->>'total')::numeric, 0),
            replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
            auth.uid(), auth.uid())
    returning * into v_quote;
  else
    insert into public.lead_quote_history (quote_id, version, snapshot, created_by)
    values (v_quote.id, v_quote.version, to_jsonb(v_quote), auth.uid());
    update public.lead_quotes set
      version = version + 1,
      items = v_items,
      options = coalesce(case when jsonb_typeof(p_quote->'options') = 'object' then p_quote->'options' end, options),
      template = left(coalesce(nullif(p_quote->>'template', ''), template), 30),
      subtotal = coalesce((p_quote->>'subtotal')::numeric, 0),
      total = coalesce((p_quote->>'total')::numeric, 0),
      share_token = coalesce(share_token, replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')),
      updated_by = auth.uid(),
      updated_at = now()
    where id = v_quote.id
    returning * into v_quote;
  end if;

  if p_send then
    update public.lead_quotes set status = 'sent', sent_at = now() where id = v_quote.id returning * into v_quote;
    if v_lead.status in ('New', 'Contacted', 'Incomplete') then
      update public.leads set status = 'Quoted' where id = v_lead.id;
    end if;
    select u.email into v_email from public.users u where u.id = auth.uid();
    insert into public.lead_activity (lead_id, organization_id, kind, note, created_by, created_by_email)
    values (v_lead.id, v_lead.organization_id, 'quote',
            'Quote v' || v_quote.version || ' sent: ₹' || to_char(v_quote.total, 'FM99,99,99,999'),
            auth.uid(), v_email);
  end if;
  return row_to_json(v_quote);
end;
$$;

-- Public, read-only quote for the client link. No base or market rates are ever returned.
create or replace function public.get_public_quote(p_token text)
returns json
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_quote public.lead_quotes;
  v_lead public.leads;
begin
  if p_token is null or length(p_token) < 32 then raise exception 'invalid_link'; end if;
  select * into v_quote from public.lead_quotes where share_token = p_token;
  if v_quote.id is null then raise exception 'invalid_link'; end if;
  select * into v_lead from public.leads where id = v_quote.lead_id and deleted_at is null;
  if v_lead.id is null then raise exception 'invalid_link'; end if;
  return json_build_object(
    'quote', json_build_object(
      'version', v_quote.version, 'items', v_quote.items, 'options', v_quote.options,
      'template', v_quote.template, 'subtotal', v_quote.subtotal, 'total', v_quote.total,
      'updated_at', v_quote.updated_at, 'sent_at', v_quote.sent_at),
    'lead', json_build_object(
      'quote_code', v_lead.quote_code, 'name', v_lead.name, 'person_name', v_lead.person_name,
      'event_type', v_lead.event_type, 'event_date', v_lead.event_date, 'event_end_date', v_lead.event_end_date,
      'event_schedule', v_lead.event_schedule, 'location', v_lead.location, 'venue_note', v_lead.venue_note),
    'business', coalesce((select s.business from public.quote_settings s where s.organization_id = v_quote.organization_id), '{}'::jsonb)
  );
end;
$$;

revoke all on function public.admin_quote_rate_card() from public;
revoke all on function public.admin_quote_save_rates(jsonb) from public;
revoke all on function public.admin_quote_save_business(jsonb) from public;
revoke all on function public.admin_get_lead_quote(uuid) from public;
revoke all on function public.admin_save_lead_quote(uuid, jsonb, boolean) from public;
revoke all on function public.get_public_quote(text) from public;
grant execute on function public.admin_quote_rate_card() to authenticated;
grant execute on function public.admin_quote_save_rates(jsonb) to authenticated;
grant execute on function public.admin_quote_save_business(jsonb) to authenticated;
grant execute on function public.admin_get_lead_quote(uuid) to authenticated;
grant execute on function public.admin_save_lead_quote(uuid, jsonb, boolean) to authenticated;
grant execute on function public.get_public_quote(text) to anon, authenticated;

-- Rate card, menus and business details are entered in the database directly (admin/rates.html),
-- never committed here: this repository is public and clients must not see base prices or costs.
