-- 017: Soft delete for leads (admins) + private client edit links.
-- Run AFTER 016. Safe to re-run.
--
-- * leads.deleted_at / deleted_by: a soft-deleted lead stays in the table (and can be restored)
--   but the leads page hides it by default. Only superadmin / opsadmin / platform_owner can
--   delete or restore.
-- * leads.edit_token: a long random secret per lead. The link
--   https://maxxeventsplanners.in/booking_form/?edit=<token> lets that one client reopen the
--   booking form with their answers filled in and update the SAME lead (same quote code).
--   The client never sees other leads; the token only unlocks its own row through the two
--   security-definer functions below. Admins can make a new token (old link stops working).

-- ---------------------------------------------------------------------------
-- 1. Columns
-- ---------------------------------------------------------------------------
alter table public.leads add column if not exists deleted_at timestamptz;
alter table public.leads add column if not exists deleted_by uuid;
alter table public.leads add column if not exists edit_token text;
alter table public.leads add column if not exists client_edited_at timestamptz;
-- Multi-day events: event_date = first day, event_end_date = last day (optional),
-- event_schedule = free text such as "6 June evening: Reception, 7 June morning: Wedding".
alter table public.leads add column if not exists event_end_date date;
alter table public.leads add column if not exists event_schedule text;
-- Guests per meal: {"breakfast":{"veg":400,"nonveg":0},"lunch":{...},"dinner":{...}}
alter table public.leads add column if not exists meal_counts jsonb;
-- Quantities asked for some services: {"return_gifts":500,"printed_invitations":800}
alter table public.leads add column if not exists extra_counts jsonb;

create unique index if not exists idx_leads_edit_token on public.leads(edit_token) where edit_token is not null;
create index if not exists idx_leads_deleted_at on public.leads(deleted_at);

-- Activity kinds for the new events.
alter table public.lead_activity drop constraint if exists lead_activity_kind_check;
alter table public.lead_activity
  add constraint lead_activity_kind_check
  check (kind in ('created', 'status_change', 'whatsapp', 'note', 'call', 'deleted', 'restored', 'client_edit', 'edit_link'));

-- ---------------------------------------------------------------------------
-- 2. Helper: may the signed-in user delete / restore / manage links for this lead?
-- ---------------------------------------------------------------------------
create or replace function public.lead_admin_can_manage(p_lead public.leads)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select p_lead.id is not null and (
    public.is_platform_owner_auth()
    or (
      public.has_role_auth(array['superadmin', 'opsadmin']::public.app_role[])
      and p_lead.organization_id = public.current_auth_organization_id()
    )
  );
$$;

revoke all on function public.lead_admin_can_manage(public.leads) from public;

-- ---------------------------------------------------------------------------
-- 3. Soft delete + restore (admins)
-- ---------------------------------------------------------------------------
create or replace function public.admin_soft_delete_lead(p_lead_id uuid)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_lead public.leads;
  v_email text;
begin
  select * into v_lead from public.leads where id = p_lead_id for update;
  if v_lead.id is null then raise exception 'lead_not_found'; end if;
  if not public.lead_admin_can_manage(v_lead) then raise exception 'not_allowed'; end if;

  if v_lead.deleted_at is null then
    update public.leads set deleted_at = now(), deleted_by = auth.uid() where id = v_lead.id
    returning * into v_lead;
    select u.email into v_email from public.users u where u.id = auth.uid();
    insert into public.lead_activity (lead_id, organization_id, kind, created_by, created_by_email)
    values (v_lead.id, v_lead.organization_id, 'deleted', auth.uid(), v_email);
  end if;
  return json_build_object('id', v_lead.id, 'deleted_at', v_lead.deleted_at);
end;
$$;

create or replace function public.admin_restore_lead(p_lead_id uuid)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_lead public.leads;
  v_email text;
begin
  select * into v_lead from public.leads where id = p_lead_id for update;
  if v_lead.id is null then raise exception 'lead_not_found'; end if;
  if not public.lead_admin_can_manage(v_lead) then raise exception 'not_allowed'; end if;

  if v_lead.deleted_at is not null then
    update public.leads set deleted_at = null, deleted_by = null where id = v_lead.id
    returning * into v_lead;
    select u.email into v_email from public.users u where u.id = auth.uid();
    insert into public.lead_activity (lead_id, organization_id, kind, created_by, created_by_email)
    values (v_lead.id, v_lead.organization_id, 'restored', auth.uid(), v_email);
  end if;
  return json_build_object('id', v_lead.id, 'deleted_at', v_lead.deleted_at);
end;
$$;

revoke all on function public.admin_soft_delete_lead(uuid) from public;
revoke all on function public.admin_restore_lead(uuid) from public;
grant execute on function public.admin_soft_delete_lead(uuid) to authenticated;
grant execute on function public.admin_restore_lead(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 4. Client edit link: get (or make) the token for a lead (staff)
-- ---------------------------------------------------------------------------
create or replace function public.admin_lead_edit_token(p_lead_id uuid, p_regenerate boolean default false)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_lead public.leads;
  v_email text;
begin
  if not public.has_role_auth(array['platform_owner', 'superadmin', 'opsadmin', 'manager']::public.app_role[]) then
    raise exception 'not_allowed';
  end if;
  select * into v_lead from public.leads where id = p_lead_id for update;
  if v_lead.id is null then raise exception 'lead_not_found'; end if;
  if not public.is_platform_owner_auth()
     and v_lead.organization_id is distinct from public.current_auth_organization_id() then
    raise exception 'not_allowed';
  end if;
  if v_lead.deleted_at is not null then raise exception 'lead_deleted'; end if;

  if v_lead.edit_token is null or p_regenerate then
    update public.leads
    set edit_token = replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')
    where id = v_lead.id
    returning * into v_lead;
    select u.email into v_email from public.users u where u.id = auth.uid();
    insert into public.lead_activity (lead_id, organization_id, kind, note, created_by, created_by_email)
    values (v_lead.id, v_lead.organization_id, 'edit_link',
            case when p_regenerate then 'New client edit link made (old link stopped working)' else 'Client edit link made' end,
            auth.uid(), v_email);
  end if;
  return json_build_object('token', v_lead.edit_token, 'quote_code', v_lead.quote_code);
end;
$$;

revoke all on function public.admin_lead_edit_token(uuid, boolean) from public;
grant execute on function public.admin_lead_edit_token(uuid, boolean) to authenticated;

-- ---------------------------------------------------------------------------
-- 5. Client side (anon): read own lead by token, and update it
-- ---------------------------------------------------------------------------
create or replace function public.get_lead_for_client_edit(p_token text)
returns json
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_lead public.leads;
begin
  if p_token is null or length(p_token) < 32 then raise exception 'invalid_link'; end if;
  select * into v_lead from public.leads
  where edit_token = p_token and deleted_at is null;
  if v_lead.id is null then raise exception 'invalid_link'; end if;
  if v_lead.status in ('Confirmed', 'Cancelled') then raise exception 'locked'; end if;

  return json_build_object(
    'quote_code', v_lead.quote_code,
    'name', v_lead.name,
    'phone', v_lead.phone,
    'person_name', v_lead.person_name,
    'event_type', v_lead.event_type,
    'event_date', v_lead.event_date,
    'event_end_date', v_lead.event_end_date,
    'event_schedule', v_lead.event_schedule,
    'meal_counts', v_lead.meal_counts,
    'extra_counts', v_lead.extra_counts,
    'location', v_lead.location,
    'venue_type', v_lead.venue_type,
    'venue_note', v_lead.venue_note,
    'budget', v_lead.budget,
    'non_veg_count', v_lead.non_veg_count,
    'veg_count', v_lead.veg_count,
    'notes', v_lead.notes,
    'veg_menus', v_lead.veg_menus,
    'services', v_lead.services
  );
end;
$$;

create or replace function public.client_update_lead(p_token text, payload jsonb)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_lead public.leads;
  f public.leads;
begin
  if p_token is null or length(p_token) < 32 then raise exception 'invalid_link'; end if;
  select * into v_lead from public.leads
  where edit_token = p_token and deleted_at is null
  for update;
  if v_lead.id is null then raise exception 'invalid_link'; end if;
  if v_lead.status in ('Confirmed', 'Cancelled') then raise exception 'locked'; end if;
  -- Guard against a script hammering one link.
  if v_lead.client_edited_at is not null and v_lead.client_edited_at > now() - interval '10 seconds' then
    raise exception 'rate_limited';
  end if;

  f := public.lead_fields_from_payload(payload);
  if length(f.name) < 2 then raise exception 'invalid_name'; end if;
  if public.normalize_phone_in(f.phone) is null then raise exception 'invalid_phone'; end if;

  update public.leads set
    name = f.name, phone = f.phone, person_name = f.person_name, event_type = f.event_type,
    event_date = f.event_date, event_end_date = f.event_end_date, event_schedule = f.event_schedule, meal_counts = f.meal_counts, extra_counts = f.extra_counts,
    location = f.location, venue_type = f.venue_type,
    venue_note = f.venue_note, budget = f.budget, services_count = f.services_count,
    non_veg_count = f.non_veg_count, veg_count = f.veg_count, notes = f.notes,
    veg_menus = f.veg_menus, services = f.services,
    status = case when status = 'Incomplete' then 'New' else status end,
    client_edited_at = now()
  where id = v_lead.id
  returning * into v_lead;

  insert into public.lead_activity (lead_id, organization_id, kind, note, created_by_email)
  values (v_lead.id, v_lead.organization_id, 'client_edit', 'Client updated their requirements using the edit link', 'client');

  return json_build_object('quote_code', v_lead.quote_code, 'status', v_lead.status);
end;
$$;

revoke all on function public.get_lead_for_client_edit(text) from public;
revoke all on function public.client_update_lead(text, jsonb) from public;
grant execute on function public.get_lead_for_client_edit(text) to anon, authenticated;
grant execute on function public.client_update_lead(text, jsonb) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 6. Booking form save functions re-created from 015, now also storing the
--    multi-day fields (event_end_date, event_schedule). Nothing else changes.
-- ---------------------------------------------------------------------------
create or replace function public.lead_fields_from_payload(payload jsonb)
returns public.leads
language plpgsql
immutable
set search_path = public
as $$
declare
  r public.leads;
begin
  r.name := left(trim(coalesce(payload->>'name', '')), 100);
  r.phone := left(trim(coalesce(payload->>'phone', '')), 30);
  r.person_name := left(nullif(trim(coalesce(payload->>'person_name', payload->>'personName', '')), ''), 100);
  r.event_type := left(nullif(trim(coalesce(payload->>'event_type', payload->>'eventType', '')), ''), 100);
  begin
    r.event_date := nullif(trim(coalesce(payload->>'event_date', payload->>'date', '')), '')::date;
  exception when others then
    r.event_date := null;
  end;
  -- Multi-day events (017): optional last day + which function happens on which day.
  begin
    r.event_end_date := nullif(trim(coalesce(payload->>'event_end_date', payload->>'endDate', '')), '')::date;
  exception when others then
    r.event_end_date := null;
  end;
  if r.event_end_date is not null and (r.event_date is null or r.event_end_date <= r.event_date) then
    r.event_end_date := null;
  end if;
  r.event_schedule := left(nullif(trim(coalesce(payload->>'event_schedule', payload->>'schedule', '')), ''), 1000);
  -- Guests per meal: only breakfast / lunch / dinner, veg / nonveg, whole numbers 0..100000.
  select nullif(coalesce(jsonb_object_agg(m.key, jsonb_build_object(
           'veg', least(greatest(public.safe_int(m.value->>'veg', 0), 0), 100000),
           'nonveg', least(greatest(public.safe_int(m.value->>'nonveg', 0), 0), 100000))), '{}'::jsonb), '{}'::jsonb)
    into r.meal_counts
  from jsonb_each(case when jsonb_typeof(coalesce(payload->'meal_counts', payload->'mealCounts')) = 'object'
                       then coalesce(payload->'meal_counts', payload->'mealCounts') else '{}'::jsonb end) as m
  where m.key in ('breakfast', 'lunch', 'dinner') and jsonb_typeof(m.value) = 'object';
  -- Service quantities: only known keys, whole numbers 1..100000.
  select nullif(coalesce(jsonb_object_agg(e.key, least(public.safe_int(e.value, 0), 100000)), '{}'::jsonb), '{}'::jsonb)
    into r.extra_counts
  from jsonb_each_text(case when jsonb_typeof(coalesce(payload->'extra_counts', payload->'extraCounts')) = 'object'
                            then coalesce(payload->'extra_counts', payload->'extraCounts') else '{}'::jsonb end) as e
  where e.key in ('return_gifts', 'printed_invitations') and public.safe_int(e.value, 0) > 0;
  r.location := left(nullif(trim(coalesce(payload->>'location', '')), ''), 200);
  r.venue_type := left(nullif(trim(coalesce(payload->>'venue_type', payload->>'venueType', '')), ''), 100);
  r.venue_note := left(nullif(trim(coalesce(payload->>'venue_note', payload->>'venueNote', payload->>'venueName', '')), ''), 200);
  r.budget := left(nullif(trim(coalesce(payload->>'budget', '')), ''), 60);
  r.services_count := public.safe_int(coalesce(payload->>'services_count', payload->>'servicesCount'), 0);
  r.non_veg_count := left(nullif(trim(coalesce(payload->>'non_veg_count', payload->>'nonVegCount', '')), ''), 20);
  r.veg_count := left(nullif(trim(coalesce(payload->>'veg_count', payload->>'vegCount', '')), ''), 20);
  r.notes := left(nullif(trim(coalesce(payload->>'notes', '')), ''), 4000);
  r.veg_menus := case when jsonb_typeof(coalesce(payload->'veg_menus', payload->'vegMenus')) = 'object'
                      then coalesce(payload->'veg_menus', payload->'vegMenus') else '{}'::jsonb end;
  r.services := case when jsonb_typeof(payload->'services') = 'object' then payload->'services' else '{}'::jsonb end;
  r.last_step := least(greatest(public.safe_int(payload->>'last_step', 0), 0), 6);
  -- Marketing channel (where the customer came from). Whitelisted; anything else -> null.
  r.channel := lower(nullif(trim(coalesce(payload->>'channel', '')), ''));
  if r.channel is not null and r.channel not in
     ('instagram', 'facebook', 'meta_ad', 'google', 'google_ad', 'whatsapp', 'referral', 'vendor', 'youtube', 'direct', 'other') then
    r.channel := 'other';
  end if;
  -- UTM tags: only known keys, short values.
  select coalesce(jsonb_object_agg(k, left(v, 100)), '{}'::jsonb) into r.utm
  from jsonb_each_text(case when jsonb_typeof(payload->'utm') = 'object' then payload->'utm' else '{}'::jsonb end) as t(k, v)
  where k in ('utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'ref', 'fbclid', 'gclid');
  if r.utm = '{}'::jsonb then r.utm := null; end if;
  return r;
end;
$$;

revoke all on function public.lead_fields_from_payload(jsonb) from public;

-- Draft + final confirm re-created from 014, now storing channel + utm.
create or replace function public.save_public_lead_draft(payload jsonb, p_token text default null)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_org_id uuid;
  f public.leads;
  v_e164 text;
  v_hash text;
  v_token text;
  v_row public.leads;
begin
  select o.id into v_org_id
  from public.organizations o
  where o.name = 'MAXX Events' and coalesce(o.status, 'active') = 'active'
  limit 1;
  if v_org_id is null then
    raise exception 'MAXX Events organization not found';
  end if;

  f := public.lead_fields_from_payload(payload);
  if length(f.name) < 2 then raise exception 'invalid_name'; end if;
  v_e164 := public.normalize_phone_in(f.phone);
  if v_e164 is null then raise exception 'invalid_phone'; end if;

  -- Update an existing draft (token must match; only while still Incomplete).
  if p_token is not null and length(p_token) >= 32 then
    v_hash := encode(sha256(convert_to(p_token, 'UTF8')), 'hex');
    select * into v_row from public.leads
    where organization_id = v_org_id and draft_token_hash = v_hash;

    if v_row.id is not null then
      if v_row.status = 'Incomplete' then
        update public.leads set
          name = f.name, phone = f.phone, person_name = f.person_name, event_type = f.event_type,
          event_date = f.event_date, event_end_date = f.event_end_date, event_schedule = f.event_schedule, meal_counts = f.meal_counts, extra_counts = f.extra_counts, location = f.location, venue_type = f.venue_type,
          venue_note = f.venue_note, budget = f.budget, services_count = f.services_count,
          non_veg_count = f.non_veg_count, veg_count = f.veg_count, notes = f.notes,
          veg_menus = f.veg_menus, services = f.services,
          last_step = greatest(coalesce(last_step, 0), f.last_step),
          channel = coalesce(channel, f.channel), utm = coalesce(utm, f.utm)
        where id = v_row.id
        returning * into v_row;
      end if;
      -- already confirmed -> nothing to change, just echo
      return json_build_object('quote_code', v_row.quote_code, 'status', v_row.status, 'token', p_token);
    end if;
    -- unknown token -> fall through and start a fresh draft
  end if;

  -- New draft: same spam guard as final submissions.
  if (select count(*) from public.leads l
      where l.organization_id = v_org_id and l.phone_e164 = v_e164
        and l.created_at > now() - interval '1 hour') >= 5 then
    raise exception 'rate_limited';
  end if;
  if (select count(*) from public.leads l
      where l.organization_id = v_org_id and l.source = 'form'
        and l.created_at > now() - interval '1 minute') >= 60 then
    raise exception 'rate_limited';
  end if;

  v_token := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  v_hash := encode(sha256(convert_to(v_token, 'UTF8')), 'hex');

  insert into public.leads (
    organization_id, quote_code, name, phone, person_name, event_type, event_date, event_end_date, event_schedule, meal_counts, extra_counts, location,
    venue_type, venue_note, budget, services_count, non_veg_count, veg_count, notes,
    veg_menus, services, status, source, submitted_at, last_step, draft_token_hash, channel, utm
  ) values (
    v_org_id, public.gen_lead_quote_code(v_org_id), f.name, f.phone, f.person_name, f.event_type,
    f.event_date, f.event_end_date, f.event_schedule, f.meal_counts, f.extra_counts, f.location, f.venue_type, f.venue_note, f.budget, f.services_count,
    f.non_veg_count, f.veg_count, f.notes, f.veg_menus, f.services,
    'Incomplete', 'form', now(), f.last_step, v_hash, f.channel, f.utm
  ) returning * into v_row;

  return json_build_object('quote_code', v_row.quote_code, 'status', v_row.status, 'token', v_token);
end;
$$;

revoke all on function public.save_public_lead_draft(jsonb, text) from public;
grant execute on function public.save_public_lead_draft(jsonb, text) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 4. Final confirm (anon): turns a draft into 'New', or creates a new lead
-- ---------------------------------------------------------------------------
create or replace function public.create_public_lead(payload jsonb, p_token text default null)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_org_id uuid;
  f public.leads;
  v_e164 text;
  v_hash text;
  v_row public.leads;
begin
  select o.id into v_org_id
  from public.organizations o
  where o.name = 'MAXX Events' and coalesce(o.status, 'active') = 'active'
  limit 1;
  if v_org_id is null then
    raise exception 'MAXX Events organization not found';
  end if;

  f := public.lead_fields_from_payload(payload);
  if length(f.name) < 2 then raise exception 'invalid_name'; end if;
  v_e164 := public.normalize_phone_in(f.phone);
  if v_e164 is null then raise exception 'invalid_phone'; end if;

  -- Finish the customer's own draft (token must match).
  if p_token is not null and length(p_token) >= 32 then
    v_hash := encode(sha256(convert_to(p_token, 'UTF8')), 'hex');
    select * into v_row from public.leads
    where organization_id = v_org_id and draft_token_hash = v_hash and status = 'Incomplete'
    for update;

    if v_row.id is not null then
      update public.leads set
        name = f.name, phone = f.phone, person_name = f.person_name, event_type = f.event_type,
        event_date = f.event_date, event_end_date = f.event_end_date, event_schedule = f.event_schedule, meal_counts = f.meal_counts, extra_counts = f.extra_counts, location = f.location, venue_type = f.venue_type,
        venue_note = f.venue_note, budget = f.budget, services_count = f.services_count,
        non_veg_count = f.non_veg_count, veg_count = f.veg_count, notes = f.notes,
        veg_menus = f.veg_menus, services = f.services,
        status = 'New', last_step = 6, submitted_at = now(), draft_token_hash = null,
        channel = coalesce(channel, f.channel), utm = coalesce(utm, f.utm)
      where id = v_row.id
      returning * into v_row;
      return json_build_object('id', v_row.id, 'quote_code', v_row.quote_code, 'status', v_row.status);
    end if;
  end if;

  -- No usable draft: create a fresh confirmed lead (same rules as migration 013).
  if (select count(*) from public.leads l
      where l.organization_id = v_org_id and l.phone_e164 = v_e164
        and l.created_at > now() - interval '1 hour') >= 5 then
    raise exception 'rate_limited';
  end if;
  if (select count(*) from public.leads l
      where l.organization_id = v_org_id and l.source = 'form'
        and l.created_at > now() - interval '1 minute') >= 60 then
    raise exception 'rate_limited';
  end if;

  insert into public.leads (
    organization_id, quote_code, name, phone, person_name, event_type, event_date, event_end_date, event_schedule, meal_counts, extra_counts, location,
    venue_type, venue_note, budget, services_count, non_veg_count, veg_count, notes,
    veg_menus, services, status, source, submitted_at, last_step, channel, utm
  ) values (
    v_org_id, public.gen_lead_quote_code(v_org_id), f.name, f.phone, f.person_name, f.event_type,
    f.event_date, f.event_end_date, f.event_schedule, f.meal_counts, f.extra_counts, f.location, f.venue_type, f.venue_note, f.budget, f.services_count,
    f.non_veg_count, f.veg_count, f.notes, f.veg_menus, f.services,
    'New', 'form', now(), 6, f.channel, f.utm
  ) returning * into v_row;

  return json_build_object('id', v_row.id, 'quote_code', v_row.quote_code, 'status', v_row.status);
end;
$$;

revoke all on function public.create_public_lead(jsonb, text) from public;
grant execute on function public.create_public_lead(jsonb, text) to anon, authenticated;

