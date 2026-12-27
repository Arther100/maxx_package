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

-- Seed: rate card (checked 26 Dec 2026) and numbered menus, for the MAXX Events organization.
do $seed$
declare
  v_org uuid;
begin
  select o.id into v_org from public.organizations o where o.name = 'MAXX Events'
  order by (select count(*) from public.leads l where l.organization_id = o.id) desc, o.created_at limit 1;
  if v_org is null then return; end if;
  insert into public.quote_rate_items
    (kind, category, name, unit, rate, low, high, source, notes, form_service, tier, meal, food_type, dishes, sort, organization_id)
  select v.*, v_org from (values
('service','Decoration','Stage / Mandap decoration – Small hall (under 300 guests)','Event',25000,15000,35000,'Listed – Madurai',null,'Stage / Mandap Decoration','small',null,null,null,10),
('service','Decoration','Stage / Mandap decoration – Medium hall (300–700)','Event',50000,35000,75000,'Listed – Madurai',null,'Stage / Mandap Decoration','medium',null,null,null,20),
('service','Decoration','Stage / Mandap decoration – Large hall (700+)','Event',100000,75000,150000,'Listed – Madurai',null,'Stage / Mandap Decoration','large',null,null,null,30),
('service','Decoration','Floral decoration (fresh) – Small hall','Event',18000,10000,25000,'Listed – Madurai','Flower prices change daily','Floral Decoration','small',null,null,null,40),
('service','Decoration','Floral decoration (fresh) – Medium hall','Event',35000,25000,50000,'Estimate – check','Flower prices change daily','Floral Decoration','medium',null,null,null,50),
('service','Decoration','Floral decoration (fresh) – Large hall','Event',70000,50000,100000,'Estimate – check','Flower prices change daily','Floral Decoration','large',null,null,null,60),
('service','Decoration','Backdrop decoration','Event',15000,8000,25000,'Estimate – check',null,'Backdrop Decoration',null,null,null,null,70),
('service','Decoration','Balloon decoration','Event',6000,3000,15000,'Listed – online',null,'Balloon Decoration',null,null,null,null,80),
('service','Decoration','Walkway / flower panthal','Event',20000,10000,40000,'Estimate – check',null,'Walkway / Flower Panthal',null,null,null,null,90),
('service','Decoration','Welcome board / name board','Piece',2500,1500,5000,'Estimate – check',null,'Welcome Board / Name Board',null,null,null,null,100),
('service','Decoration','Plate & table decoration','Table',500,300,1000,'Estimate – check',null,'Plate & Table Decoration',null,null,null,null,110),
('service','Decoration','Tent / shamiana setup','Sq ft',12,8,20,'Estimate – check',null,'Tent / Shamiana Setup',null,null,null,null,120),
('service','Decoration','Car decoration','Car',5000,3000,10000,'Estimate – check',null,'Car Decoration',null,null,null,null,130),
('service','Decoration','Flower car / chariot entry','Event',21000,15000,35000,'Listed – online',null,'Flower Car / Chariot Entry',null,null,null,null,140),
('service','Decoration','Haldi stage setup','Event',15000,8000,25000,'Estimate – check',null,'Haldi Stage Setup',null,null,null,null,150),
('service','Decoration','Mehndi seating decoration','Event',12000,8000,20000,'Estimate – check',null,'Mehndi Seating Decoration',null,null,null,null,160),
('service','Garland & Floral','Bride / groom garland (malai) set','Pair',4500,2500,10000,'Estimate – check','Market rate','Bride / Groom Garland (Malai) Set',null,null,null,null,170),
('service','Garland & Floral','Floral jewellery for bride / girl','Set',4000,2500,8000,'Estimate – check','Market rate','Floral Jewellery for Bride / Girl',null,null,null,null,180),
('service','Garland & Floral','Flower crown','Piece',800,500,1500,'Estimate – check',null,'Flower Crown',null,null,null,null,190),
('service','Garland & Floral','Garland for family (parents set)','Set',2500,1500,4000,'Estimate – check',null,'Garland for Family (Parents Set)',null,null,null,null,200),
('service','Garland & Floral','Flower petal shower setup','Event',3500,2000,6000,'Estimate – check',null,'Flower Petal Shower Setup',null,null,null,null,210),
('service','Garland & Floral','Fresh flower basket','Piece',1000,500,2000,'Estimate – check',null,'Fresh Flower Basket',null,null,null,null,220),
('service','Garland & Floral','Banana stem & traditional decor','Event',5000,3000,8000,'Estimate – check',null,'Banana Stem & Traditional Decor',null,null,null,null,230),
('service','Photography & Video','Photo + video team (combo)','Day',40000,18000,55000,'Listed – Madurai',null,null,null,null,null,null,240),
('service','Photography & Video','Traditional photography','Day',15000,6000,25000,'Listed – Madurai',null,'Traditional Photography',null,null,null,null,250),
('service','Photography & Video','Traditional videography','Day',18000,13000,25000,'Listed – Madurai',null,'Traditional Videography',null,null,null,null,260),
('service','Photography & Video','Candid photography','Day',25000,15000,35000,'Listed – Madurai',null,'Candid Photography',null,null,null,null,270),
('service','Photography & Video','Drone photography / videography','Day',12000,8000,20000,'Estimate – check',null,'Drone Photography / Videography',null,null,null,null,280),
('service','Photography & Video','Pre-event / pre-wedding shoot','Shoot',15000,10000,25000,'Listed – Madurai',null,'Pre-Event / Pre-Wedding Shoot',null,null,null,null,290),
('service','Photography & Video','Photo album (flush mount)','Album',12000,10000,20000,'Listed – Madurai',null,'Photo Album (Flush Mount)',null,null,null,null,300),
('service','Photography & Video','Edited highlight video (cinematic)','Video',18000,10000,25000,'Listed – Madurai',null,'Edited Highlight Video (Cinematic)',null,null,null,null,310),
('service','Photography & Video','Reels / social media edit','Reel',2500,1500,5000,'Estimate – check',null,'Reels / Social Media Edit',null,null,null,null,320),
('service','Photography & Video','Complimentary photo frame','Piece',1500,1000,3000,'Estimate – check',null,'Complimentary Photo Frame',null,null,null,null,330),
('service','Photography & Video','Slideshow & projection screen','Event',8000,5000,15000,'Estimate – check',null,'Slideshow & Projection Screen',null,null,null,null,340),
('service','Catering & Food','Breakfast – veg','Plate',130,90,180,'Estimate – check',null,null,null,null,null,null,350),
('service','Catering & Food','Lunch – veg (basic menu)','Plate',150,120,180,'Listed – Madurai',null,null,null,null,null,null,360),
('service','Catering & Food','Lunch – veg (premium menu)','Plate',275,200,350,'Listed – Madurai',null,null,null,null,null,null,370),
('service','Catering & Food','Dinner – veg','Plate',220,150,300,'Listed – Madurai',null,null,null,null,null,null,380),
('service','Catering & Food','Lunch / dinner – non-veg (basic)','Plate',300,170,350,'Listed – Madurai',null,null,null,null,null,null,390),
('service','Catering & Food','Lunch / dinner – non-veg (premium)','Plate',425,350,500,'Listed – Madurai',null,null,null,null,null,null,400),
('service','Catering & Food','Welcome drink','Guest',25,15,40,'Estimate – check',null,'Welcome Drink',null,null,null,null,410),
('service','Catering & Food','Outdoor / tent catering extra','Plate',30,20,50,'Estimate – check',null,'Outdoor / Tent Catering',null,null,null,null,420),
('service','Catering & Food','Buffet setup & service staff','Event',8000,5000,15000,'Estimate – check',null,'Buffet Setup & Service Staff',null,null,null,null,430),
('service','Catering & Food','Waiters / service boys','Person per shift',800,600,1000,'Estimate – check',null,'Waiters / Service Boys',null,null,null,null,440),
('service','Catering & Food','Water bottle & refreshments','Guest',10,8,15,'Estimate – check',null,'Water Bottle & Refreshments',null,null,null,null,450),
('service','Live Stalls','Popcorn stall','Stall (3–4 hrs)',5000,4000,8000,'Listed – online',null,'Popcorn Stall',null,null,null,null,460),
('service','Live Stalls','Spring potato stall','Stall (3–4 hrs)',6500,5000,10000,'Estimate – check',null,'Spring Potato Stall',null,null,null,null,470),
('service','Live Stalls','Kulfi stall','Guest',35,25,50,'Estimate – check',null,'Kulfi Stall',null,null,null,null,480),
('service','Live Stalls','Ice cream / dessert stall','Guest',50,30,80,'Estimate – check',null,'Ice Cream / Dessert Stall',null,null,null,null,490),
('service','Live Stalls','Juice / mocktail counter','Guest',50,30,80,'Estimate – check',null,'Juice / Mocktail Counter',null,null,null,null,500),
('service','Live Stalls','Chaat / pani puri stall','Guest',60,40,100,'Estimate – check',null,'Chaat / Pani Puri Stall',null,null,null,null,510),
('service','Live Stalls','Cotton candy stall','Stall (3–4 hrs)',5000,4000,8000,'Listed – online',null,'Cotton Candy Stall',null,null,null,null,520),
('service','Live Stalls','Live cooking counter','Guest',80,50,150,'Estimate – check',null,'Live Cooking Counter',null,null,null,null,530),
('service','Entertainment & Games','360° video booth','4 hours',30000,20000,50000,'Listed – Chennai',null,'360° Video Booth',null,null,null,null,540),
('service','Entertainment & Games','Live photo booth (with prints)','4 hours',20000,8000,35000,'Listed – Chennai',null,'Live Photo Booth',null,null,null,null,550),
('service','Entertainment & Games','Balloon shooting game','Event',4000,3000,6000,'Estimate – check',null,'Balloon Shooting Game',null,null,null,null,560),
('service','Entertainment & Games','VR games','Event',12000,8000,20000,'Estimate – check',null,'VR Games',null,null,null,null,570),
('service','Entertainment & Games','Bouncy castle / kids play area','Day',5000,3000,8000,'Estimate – check',null,'Bouncy Castle / Kids Play Area',null,null,null,null,580),
('service','Entertainment & Games','Caricature artist','3 hours',12000,8000,20000,'Estimate – check',null,'Caricature Artist',null,null,null,null,590),
('service','Entertainment & Games','Temporary tattoo artist','Event',7000,5000,12000,'Estimate – check',null,'Temporary Tattoo Artist',null,null,null,null,600),
('service','Entertainment & Games','Face painting','Event',5000,3000,8000,'Estimate – check',null,'Face Painting',null,null,null,null,610),
('service','Entertainment & Games','Magic show','Show',8000,5000,15000,'Estimate – check',null,'Magic Show',null,null,null,null,620),
('service','Entertainment & Games','Anchor / emcee','Event',10000,5000,20000,'Estimate – check',null,'Anchor / Emcee',null,null,null,null,630),
('service','Makeup & Styling','Bridal / event makeup (HD)','Function',12000,8000,15000,'Listed – Madurai',null,'Bridal / Event Makeup',null,null,null,null,640),
('service','Makeup & Styling','Bridal airbrush makeup','Function',20000,15000,25000,'Listed – Madurai',null,null,null,null,null,null,650),
('service','Makeup & Styling','Family / guest makeup','Person',4500,3000,6000,'Listed – Madurai',null,null,null,null,null,null,660),
('service','Makeup & Styling','Hair styling','Person',2500,1500,4000,'Estimate – check',null,'Hair Styling',null,null,null,null,670),
('service','Makeup & Styling','Saree draping','Person',800,500,1500,'Estimate – check',null,'Saree Draping',null,null,null,null,680),
('service','Makeup & Styling','Grooming for groom','Person',3500,2000,6000,'Estimate – check',null,'Grooming for Groom',null,null,null,null,690),
('service','Makeup & Styling','Mehendi artist – bride (full)','Bride',3000,2000,5000,'Listed – Madurai',null,'Mehendi Artist',null,null,null,null,700),
('service','Makeup & Styling','Mehendi artist – guests','Hand',150,100,500,'Listed – Madurai',null,null,null,null,null,null,710),
('service','Makeup & Styling','Haldi application setup','Event',5000,3000,8000,'Estimate – check',null,'Haldi Application Setup',null,null,null,null,720),
('service','Gifts & Thambulam','Thambulam – coconut & betel leaf','Set',60,40,80,'Estimate – check',null,'Thambulam – Coconut & Betel Leaf',null,null,null,null,730),
('service','Gifts & Thambulam','Thambulam – full traditional set','Set',180,120,300,'Estimate – check',null,'Thambulam – Full Traditional Set',null,null,null,null,740),
('service','Gifts & Thambulam','Return gift bag (bag only)','Piece',25,7,70,'Listed – online',null,'Return Gift Bags',null,null,null,null,750),
('service','Gifts & Thambulam','Small gift packing','Piece',15,10,30,'Estimate – check',null,'Small Gift Packing',null,null,null,null,760),
('service','Gifts & Thambulam','Haldi / turmeric gift packing','Piece',25,15,40,'Estimate – check',null,'Haldi / Turmeric Gift Packing',null,null,null,null,770),
('service','Gifts & Thambulam','Guest book / memory book','Piece',1200,800,2500,'Estimate – check',null,'Guest Book / Memory Book',null,null,null,null,780),
('service','Lighting & Effects','Extra hall lighting (LED / truss)','Event',20000,10000,40000,'Estimate – check',null,'Extra Hall Lighting (LED / Truss)',null,null,null,null,790),
('service','Lighting & Effects','Stage lighting','Event',12000,8000,25000,'Estimate – check',null,'Stage Lighting',null,null,null,null,800),
('service','Lighting & Effects','LED dance floor','Event',35000,25000,60000,'Estimate – check',null,'LED Dance Floor',null,null,null,null,810),
('service','Lighting & Effects','Smoke machine / dry fog entry','Event',12000,8000,21000,'Listed – online',null,'Smoke Machine / Fog Effect',null,null,null,null,820),
('service','Lighting & Effects','Fireworks / sparklers','Event',10000,5000,20000,'Estimate – check',null,'Fireworks / Sparklers',null,null,null,null,830),
('service','Lighting & Effects','Cold pyro / stage fire entry','Event',12000,8000,25000,'Listed – Chennai',null,'Cold Pyro / Stage Fire Effect',null,null,null,null,840),
('service','Lighting & Effects','Confetti cannon','Piece',300,150,500,'Listed – online',null,'Confetti Cannon',null,null,null,null,850),
('service','Lighting & Effects','Butterfly release','Event',12000,8000,20000,'Estimate – check',null,'Butterfly Release',null,null,null,null,860),
('service','Music & Sound','DJ & sound system (with lights)','Event',18000,15000,25000,'Listed – Madurai',null,'DJ & Sound System',null,null,null,null,870),
('service','Music & Sound','Live band / music','Event',40000,25000,75000,'Estimate – check',null,'Live Band / Music',null,null,null,null,880),
('service','Music & Sound','Sound system only','Event',7000,5000,12000,'Estimate – check',null,'Sound System Only',null,null,null,null,890),
('service','Music & Sound','Nadaswaram / thavil (melam)','Event',15000,10000,30000,'Listed – Tamil Nadu',null,'Nadaswaram / Traditional Music',null,null,null,null,900),
('service','Planning & Support','On-site event coordinator','Day',5000,3000,8000,'Estimate – check',null,'On-site Event Coordinator',null,null,null,null,910),
('service','Planning & Support','Seating arrangement','Chair',25,15,40,'Estimate – check',null,'Seating Arrangement',null,null,null,null,920),
('service','Planning & Support','Security staff','Guard per shift',1200,1000,1800,'Estimate – check',null,'Security Staff',null,null,null,null,930),
('service','Planning & Support','Parking management','Staff per shift',1000,800,1200,'Estimate – check',null,'Parking Management',null,null,null,null,940),
('service','Planning & Support','Generator backup (62.5 kVA)','Day',8000,6000,12000,'Listed – Chennai','Diesel extra at actuals','Generator Backup',null,null,null,null,950),
('service','Planning & Support','Projector & screen setup','Day',5000,3000,8000,'Estimate – check',null,'Projector & Screen Setup',null,null,null,null,960),
('service','Invitations','Digital invitation card','Design',2000,1000,5000,'Estimate – check',null,'Digital Invitation Card',null,null,null,null,970),
('service','Invitations','Printed invitation card','Card',40,10,150,'Listed – Tamil Nadu',null,'Printed Invitation Card',null,null,null,null,980),
('service','Transportation','Guest pickup & drop (car)','Car per day',3000,2500,4000,'Estimate – check',null,'Guest Pickup & Drop',null,null,null,null,990),
('service','Transportation','Tempo traveller (12 seater) – local','Day',7500,7250,8000,'Listed – Madurai','+ driver ₹500–₹700 per day','Tempo Traveller / Bus Booking',null,null,null,null,1000),
('service','Transportation','Tempo traveller (12 seater) – outstation','Km',25,20,35,'Listed – Madurai','Min 300 km per day; tolls extra',null,null,null,null,null,1010),
('service','Transportation','Airport / station pickup','Trip',1000,800,1500,'Estimate – check',null,'Airport / Station Pickup',null,null,null,null,1020),
('service','Transportation','Bridal car arrangement','Day',8000,5000,20000,'Estimate – check',null,'Bridal Car Arrangement',null,null,null,null,1030),
('service','Accommodation','Hotel room booking','Room per night',3000,2000,6000,'Estimate – check',null,'Hotel Room Booking',null,null,null,null,1040),
('service','Accommodation','Bridal suite arrangement','Night',8000,5000,15000,'Estimate – check',null,'Bridal Suite Arrangement',null,null,null,null,1050),
('service','Accommodation','Room decoration','Room',3500,2000,8000,'Estimate – check',null,'Room Decoration',null,null,null,null,1060),
('service','Accommodation','Luggage handling','Event',3000,2000,5000,'Estimate – check',null,'Luggage Handling',null,null,null,null,1070),
('service','Extra charges','Travel – Chennai / Coimbatore events','Event',12000,8000,20000,'Your decision','Team travel, stay and decor transport',null,null,null,null,null,1080),
('menu','Menus – Wedding Virundhu','Virundhu 1','Plate',160,null,null,'Suggested',null,null,null,'Lunch','Veg','Sweet pongal, Vadai, Appalam, Rice, Sambar, Rasam, Mor, Poriyal, Kootu, Pickle, Curd, Payasam',2010),
('menu','Menus – Wedding Virundhu','Virundhu 2','Plate',220,null,null,'Suggested',null,null,null,'Lunch','Veg','Jangiri, Masal vadai, Appalam, Rice, Paruppu with ghee, Sambar, Vathal kuzhambu, Rasam, Mor, Beans poriyal, Cabbage poriyal, Avial, Kootu, Pickle, Curd, Paal payasam, Banana',2020),
('menu','Menus – Wedding Virundhu','Virundhu 3 (24-item banana leaf)','Plate',320,null,null,'Suggested',null,null,null,'Lunch','Veg','Jangiri, Laddu, Medhu vadai, Appalam, Vathal, Rice, Paruppu with ghee, Sambar, Vathal kuzhambu, Mor kuzhambu, Rasam, Mor, Beans poriyal, Carrot poriyal, Ennai kathirikai, Avial, Kootu, Pachadi, Pickle, Chips, Curd, Paal payasam, Pazha payasam, Banana',2030),
('menu','Menus – Regional South Indian','Kongu Veg 1','Plate',200,null,null,'Suggested',null,null,null,'Lunch','Veg','Arisi paruppu sadham, Kongu sambar, Thakkali rasam, Kootu, Poriyal, Appalam, Curd, Pickle, Paruppu payasam',2040),
('menu','Menus – Regional South Indian','Chettinad Veg 1','Plate',260,null,null,'Suggested',null,null,null,'Dinner','Veg','Chettinad paniyaram, Mushroom Chettinad masala, Idiyappam, Veg kurma, Chettinad kara kuzhambu, Rice, Rasam, Poriyal, Curd, Kavuni arisi',2050),
('menu','Menus – Non-veg Meals','Non-veg 1','Plate',250,null,null,'Suggested',null,null,null,'Lunch / Dinner','Non-veg','Chicken biryani, Onion raitha, Chicken gravy, Boiled egg, Rice, Rasam, Curd, Bread halwa',2060),
('menu','Menus – Non-veg Meals','Non-veg 2','Plate',320,null,null,'Suggested',null,null,null,'Lunch / Dinner','Non-veg','Chicken biryani, Chicken 65, Onion raitha, Brinjal thalcha, Boiled egg, Rice, Chicken kuzhambu, Rasam, Curd, Bread halwa, Ice cream',2070),
('menu','Menus – Non-veg Meals','Non-veg 3','Plate',420,null,null,'Suggested',null,null,null,'Lunch / Dinner','Non-veg','Mutton biryani, Chicken 65, Onion raitha, Brinjal thalcha, Egg masala, Rice, Mutton kuzhambu, Rasam, Curd, Gulab jamun, Ice cream, Beeda',2080),
('menu','Menus – Non-veg Meals','Non-veg 4','Plate',520,null,null,'Suggested',null,null,null,'Lunch / Dinner','Non-veg','Mutton biryani, Chicken pepper fry, Fish fry, Onion raitha, Brinjal thalcha, Egg masala, Parotta, Chicken salna, Rice, Mutton kuzhambu, Rasam, Curd, Elaneer payasam, Ice cream, Beeda',2090),
('menu','Menus – Non-veg Meals','Non-veg 5 (premium)','Plate',680,null,null,'Suggested',null,null,null,'Dinner','Non-veg','Welcome soup, Mutton biryani, Chicken biryani, Chicken lollipop, Mutton sukka, Fish fry, Prawn masala, Onion raitha, Brinjal thalcha, Parotta, Chicken salna, Rice, Mutton kuzhambu, Rasam, Curd, Carrot halwa, Ice cream, Fruit salad, Beeda',2100),
('menu','Menus – Regional South Indian','Kongu Non-veg 1','Plate',380,null,null,'Suggested',null,null,null,'Lunch','Non-veg','Kongu pallipalayam chicken, Arisi paruppu sadham, Mutton kuzhambu, Chicken kuzhambu, Egg podimas, Rice, Rasam, Curd, Payasam',2110),
('menu','Menus – Regional South Indian','Chettinad Non-veg 1','Plate',450,null,null,'Suggested',null,null,null,'Lunch / Dinner','Non-veg','Chettinad chicken, Mutton chukka, Nethili fry, Idiyappam, Rice, Kara kuzhambu, Rasam, Curd, Kavuni arisi',2120),
('menu','Menus – Regional South Indian','Madurai Non-veg 1','Plate',420,null,null,'Suggested',null,null,null,'Dinner','Non-veg','Madurai mutton kari dosai, Bun parotta, Chicken salna, Mutton chukka, Kalakki, Jigarthanda, Rice, Rasam, Curd',2130),
('menu','Menus – Biryani Collection','Biryani 1','Plate',230,null,null,'Suggested',null,null,null,'Lunch / Dinner','Non-veg','Dindigul chicken biryani (seeraga samba), Onion raitha, Brinjal thalcha, Boiled egg, Bread halwa',2140),
('menu','Menus – Biryani Collection','Biryani 2','Plate',380,null,null,'Suggested',null,null,null,'Lunch / Dinner','Non-veg','Dindigul mutton biryani (seeraga samba), Chicken 65, Onion raitha, Brinjal thalcha, Boiled egg, Bread halwa',2150),
('menu','Menus – Biryani Collection','Biryani 3','Plate',420,null,null,'Suggested',null,null,null,'Lunch / Dinner','Non-veg','Ambur chicken biryani, Ambur mutton biryani, Chicken fry, Onion raitha, Brinjal thalcha, Egg, Phirni',2160),
('menu','Menus – Biryani Collection','Biryani 4 (veg)','Plate',200,null,null,'Suggested',null,null,null,'Lunch / Dinner','Veg','Veg seeraga samba biryani, Paneer 65, Onion raitha, Brinjal thalcha, Bread halwa',2170),
('menu','Menus – North Indian & Indo-Chinese','North Indian 1','Plate',280,null,null,'Suggested',null,null,null,'Dinner','Veg','Jeera pulao, Paneer butter masala, Dal makhani, Butter naan, Roti, Veg kurma, Raitha, Gulab jamun',2180),
('menu','Menus – North Indian & Indo-Chinese','North Indian 2','Plate',480,null,null,'Suggested',null,null,null,'Dinner','Non-veg','Chicken tikka, Butter chicken, Mutton rogan josh, Jeera pulao, Butter naan, Dal makhani, Raitha, Salad, Rasmalai',2190),
('menu','Menus – North Indian & Indo-Chinese','Indo-Chinese 1','Plate',240,null,null,'Suggested',null,null,null,'Dinner','Veg','Veg fried rice, Gobi manchurian, Hakka noodles, Chilli paneer, Sweet corn soup',2200),
('menu','Menus – North Indian & Indo-Chinese','Indo-Chinese 2','Plate',320,null,null,'Suggested',null,null,null,'Dinner','Non-veg','Chicken fried rice, Chilli chicken, Egg noodles, Dragon chicken, Chicken soup',2210),
('menu','Menus – Breakfast Specials','Signature Tiffin 1','Plate',180,null,null,'Suggested',null,null,null,'Breakfast','Veg','Kanchipuram idli, Thattu idli, Medhu vadai, Pongal, Sambar, Chutney (3 types), Kesari, Filter coffee',2220),
('menu','Menus – Breakfast Specials','Signature Tiffin 2','Plate',220,null,null,'Suggested',null,null,null,'Breakfast','Veg','Appam, Veg stew, Idiyappam, Coconut milk, Adai, Avial, Paniyaram, Chutney, Sweet, Filter coffee',2230),
('menu','Menus – Breakfast Specials','Non-veg Tiffin 1','Plate',260,null,null,'Suggested',null,null,null,'Breakfast','Non-veg','Idli, Dosai, Parotta, Chicken salna, Mutton paya, Kal dosai, Chutney, Sambar, Sweet, Tea / coffee',2240),
('menu','Menus – Live Counters','Live 1 – Dosa counter','Plate',70,null,null,'Suggested',null,null,null,'Any','Veg','Plain dosa, Ghee roast, Podi dosa, Onion uthappam, Chutney (3 types), Sambar',2250),
('menu','Menus – Live Counters','Live 2 – Chaat counter','Plate',60,null,null,'Suggested',null,null,null,'Evening','Veg','Pani puri, Bhel puri, Masala puri, Dahi puri, Samosa chaat',2260),
('menu','Menus – Live Counters','Live 3 – Parotta & kothu','Plate',90,null,null,'Suggested',null,null,null,'Dinner','Non-veg','Bun parotta, Kothu parotta (chicken / egg), Chicken salna, Veg salna',2270),
('menu','Menus – Live Counters','Live 4 – Tandoor','Plate',150,null,null,'Suggested',null,null,null,'Dinner','Non-veg','Chicken tikka, Tandoori chicken, Paneer tikka, Mint chutney, Onion salad',2280),
('menu','Menus – Live Counters','Live 5 – Pasta & pizza','Plate',90,null,null,'Suggested',null,null,null,'Dinner','Veg','Red sauce pasta, White sauce pasta, Mini pizza, Garlic bread',2290),
('menu','Menus – Desserts','Dessert 1','Plate',40,null,null,'Suggested',null,null,null,'Any','Veg','Gulab jamun, Ice cream (2 flavours)',2300),
('menu','Menus – Desserts','Dessert 2','Plate',70,null,null,'Suggested',null,null,null,'Any','Veg','Elaneer payasam, Carrot halwa, Ice cream (2 flavours), Fruit salad',2310),
('menu','Menus – Desserts','Dessert 3 (live)','Plate',120,null,null,'Suggested',null,null,null,'Dinner','Veg','Hot jalebi, Rabri, Kulfi, Chocolate fountain, Ice cream (3 flavours)',2320),
('menu','Menus – Healthy & Millet','Millet Tiffin 1','Plate',200,null,null,'Suggested',null,null,null,'Breakfast','Veg','Ragi dosa, Kambu koozh, Thinai pongal, Sprouts salad, Varagu upma, Chutney, Sambar, Panangkalkandu milk',2330),
('menu','Menus – Healthy & Millet','Millet Meal 1','Plate',230,null,null,'Suggested',null,null,null,'Lunch','Veg','Thinai sadham, Kuthiraivali sambar sadham, Keerai kootu, Poriyal, Rasam, Ragi laddu, Butter milk',2340)
  ) as v(kind, category, name, unit, rate, low, high, source, notes, form_service, tier, meal, food_type, dishes, sort)
  on conflict (organization_id, kind, name) do nothing;

  insert into public.quote_settings (organization_id, business)
  values (v_org, jsonb_build_object(
    'name', 'MAXX Events & Planners',
    'tagline', 'Wedding & event planners · Madurai · Chennai · Coimbatore',
    'phones', jsonb_build_array('+91 87786 67396', '+91 63696 87944'),
    'whatsapp', '918778667396',
    'email', '',
    'website', 'maxxeventsplanners.in',
    'instagram', '@maxxeventsplanners',
    'address', 'Madurai, Tamil Nadu',
    'gstin', '',
    'upi', '',
    'bank', '',
    'validity_days', 15,
    'advance_percent', 40,
    'terms', jsonb_build_array(
      '40% advance confirms your date. The balance 60% is due on or before the event day.',
      'Prices are valid for 15 days from the quote date.',
      'Food, return gifts and invitations are billed on the final count.',
      'Venue rent, electricity and generator fuel are not included unless listed.',
      'Payment by GPay, PhonePe, bank transfer or cash. GST invoice provided.')
  ))
  on conflict (organization_id) do nothing;
end
$seed$;
