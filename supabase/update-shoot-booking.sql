-- ============================================================
--  Shoot booking: free dates, date requests, and the shoot date in the client portal
--  Paste this whole file into Supabase > SQL Editor > New query and press Run.
--  It is safe to run more than once, and it changes nothing you already have.
--
--  What it adds:
--   - booking_settings: the on/off switch and your usual free days (one row).
--                       It starts switched OFF: turn it on in the dashboard's Calendar tab.
--   - booking_days:     single days you mark as free or not free, over your usual week.
--   - shoot_requests:   the dates clients ask for. Each one is also an enquiry, so it gets
--                       the holding email and the AI quote draft like any other.
--   - Nothing is ever booked by a client. A date only becomes a shoot when you confirm it.
-- ============================================================

-- Stop here with a clear message if an earlier update is missing.
do $$
begin
  if to_regclass('public.chat_leads') is null then
    raise exception 'Run supabase/update-3-chat-leads.sql first, then this file again.';
  end if;
  if to_regprocedure('public.submit_enquiry(text, text, text, text, text, text)') is null then
    raise exception 'Run supabase/update-5-portal-payments-enquiries.sql first, then this file again.';
  end if;
  if to_regclass('public.automation_settings') is null then
    raise exception 'Run supabase/update-6-automations.sql first, then this file again.';
  end if;
end $$;

-- ---------- Projects: what time the shoot starts ----------
-- (The shoot date and place are already there, from update 6.)
alter table public.projects add column if not exists job_time text;   -- shown as typed, e.g. "10:00" or "Morning"

-- ---------- Settings (always one row, id = 1) ----------
create table if not exists public.booking_settings (
  id          integer primary key default 1 check (id = 1),
  requests_on boolean not null default false,             -- off: the website shows no dates and takes no requests
  usual_days  integer[] not null default '{1,2,3,4,5}',   -- days you're normally free: 1 = Monday … 7 = Sunday
  notice_days integer not null default 3  check (notice_days between 0 and 60),    -- the soonest a client can ask for
  window_days integer not null default 90 check (window_days between 7 and 365),   -- how far ahead clients can see
  updated_at  timestamptz not null default now()
);
insert into public.booking_settings (id) values (1) on conflict do nothing;

-- ---------- Single days that differ from your usual week ----------
create table if not exists public.booking_days (
  day        date primary key,
  free       boolean not null,
  note       text,                                        -- only you see this, e.g. "Holiday"
  updated_at timestamptz not null default now()
);

-- Bank holidays (England and Wales, from gov.uk) start as not free, with their name as the note.
-- They're only added the first time, so running this file again never undoes your changes.
insert into public.booking_days (day, free, note)
select v.day::date, false, v.note
from (values
  ('2027-01-01', 'New Year''s Day'),
  ('2027-03-26', 'Good Friday'),
  ('2027-03-29', 'Easter Monday'),
  ('2027-05-03', 'Early May bank holiday'),
  ('2027-05-31', 'Spring bank holiday'),
  ('2027-08-30', 'Summer bank holiday'),
  ('2027-12-25', 'Christmas Day'),
  ('2027-12-26', 'Boxing Day'),
  ('2027-12-27', 'Bank holiday'),
  ('2027-12-28', 'Bank holiday'),
  ('2028-01-01', 'New Year''s Day'),
  ('2028-01-03', 'Bank holiday'),
  ('2028-04-14', 'Good Friday'),
  ('2028-04-17', 'Easter Monday'),
  ('2028-05-01', 'Early May bank holiday'),
  ('2028-05-29', 'Spring bank holiday'),
  ('2028-08-28', 'Summer bank holiday'),
  ('2028-12-25', 'Christmas Day'),
  ('2028-12-26', 'Boxing Day'),
  ('2029-01-01', 'New Year''s Day'),
  ('2029-03-30', 'Good Friday'),
  ('2029-04-02', 'Easter Monday'),
  ('2029-05-07', 'Early May bank holiday'),
  ('2029-05-28', 'Spring bank holiday'),
  ('2029-08-27', 'Summer bank holiday'),
  ('2029-12-25', 'Christmas Day'),
  ('2029-12-26', 'Boxing Day')
) as v(day, note)
where not exists (select 1 from public.booking_days);

-- ---------- Dates clients have asked for, one per enquiry ----------
create table if not exists public.shoot_requests (
  lead_id     uuid primary key references public.chat_leads(id) on delete cascade,
  shoot_date  date not null,
  backup_date date,
  part_of_day text not null default 'any' check (part_of_day in ('any', 'morning', 'afternoon', 'sunset')),
  status      text not null default 'new' check (status in ('new', 'confirmed', 'declined')),
  project_id  uuid references public.projects(id) on delete set null,   -- the shoot it became
  decided_at  timestamptz,
  created_at  timestamptz not null default now()
);

-- ---------- Security rules: only you can see or change these ----------
alter table public.booking_settings enable row level security;
alter table public.booking_days     enable row level security;
alter table public.shoot_requests   enable row level security;

drop policy if exists "admin manages booking settings" on public.booking_settings;
create policy "admin manages booking settings" on public.booking_settings
  for all using (public.is_admin()) with check (public.is_admin());
drop policy if exists "admin manages booking days" on public.booking_days;
create policy "admin manages booking days" on public.booking_days
  for all using (public.is_admin()) with check (public.is_admin());
drop policy if exists "admin manages shoot requests" on public.shoot_requests;
create policy "admin manages shoot requests" on public.shoot_requests
  for all using (public.is_admin()) with check (public.is_admin());

-- ---------- Which dates are free ----------
-- A date is free if it's one of your usual days (or you marked it free), it's inside the
-- notice and how-far-ahead limits, and there's no shoot on it already.
create or replace function public.free_shoot_dates()
returns setof date
language sql stable security definer set search_path = ''
as $$
  select d.day
  from public.booking_settings s
  cross join lateral (
    select (now() at time zone 'Europe/London')::date + n as day
    from generate_series(s.notice_days, s.window_days) n
  ) d
  left join public.booking_days b on b.day = d.day
  where s.id = 1
    and coalesce(b.free, extract(isodow from d.day)::integer = any (s.usual_days))
    and not exists (select 1 from public.projects p where p.job_date = d.day)
  order by d.day;
$$;

-- What the website's booking page shows: the free dates and nothing else.
create or replace function public.get_free_dates()
returns json
language sql stable security definer set search_path = ''
as $$
  select json_build_object(
    'on', s.requests_on,
    'dates', case when s.requests_on
                  then (select coalesce(json_agg(d), '[]'::json) from public.free_shoot_dates() d)
                  else '[]'::json end
  )
  from public.booking_settings s
  where s.id = 1;
$$;

-- ---------- A client asks for a date ----------
-- The booking page saves requests through this one checked door. Visitors can't read anything
-- back. Limits: 15 requests an hour in total, and 3 unanswered ones per email address.
create or replace function public.request_shoot(
  p_date date, p_name text, p_email text, p_place text,
  p_backup date default null, p_part_of_day text default 'any',
  p_phone text default null, p_service text default null, p_details text default null
)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_name    text := trim(coalesce(p_name, ''));
  v_email   text := trim(coalesce(p_email, ''));
  v_place   text := trim(coalesce(p_place, ''));
  v_details text := nullif(trim(coalesce(p_details, '')), '');
  v_part    text := coalesce(nullif(p_part_of_day, ''), 'any');
  v_backup  date := nullif(p_backup, p_date);
  v_timing  text;
  v_lead    uuid;
begin
  if not (select requests_on from public.booking_settings where id = 1) then raise exception 'requests are off'; end if;
  if length(v_name) not between 1 and 120 then raise exception 'name'; end if;
  if length(v_email) > 200 or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'email'; end if;
  if length(v_place) not between 2 and 200 then raise exception 'place'; end if;
  if length(v_details) > 3000 then raise exception 'details'; end if;
  if v_part not in ('any', 'morning', 'afternoon', 'sunset') then raise exception 'part of day'; end if;
  if p_date is null or p_date not in (select public.free_shoot_dates()) then raise exception 'date taken'; end if;
  if v_backup not in (select public.free_shoot_dates()) then raise exception 'backup taken'; end if;

  -- One at a time from here, so two requests landing together can't both slip under a limit.
  perform pg_advisory_xact_lock(hashtext('request_shoot'));

  -- Pressing Send twice only counts once.
  if exists (
    select 1 from public.shoot_requests r join public.chat_leads l on l.id = r.lead_id
    where lower(l.email) = lower(v_email) and r.shoot_date = p_date and r.status = 'new'
      and l.location = v_place and l.details is not distinct from v_details
      and r.created_at > now() - interval '1 hour'
  ) then return; end if;

  if (select count(*) from public.shoot_requests where created_at > now() - interval '1 hour') >= 15 then
    raise exception 'too many requests';
  end if;
  if (select count(*) from public.shoot_requests r join public.chat_leads l on l.id = r.lead_id
      where lower(l.email) = lower(v_email) and r.status = 'new' and l.status <> 'closed') >= 3 then
    raise exception 'already waiting';
  end if;

  -- Written out in words, because this line also goes in the holding email and to the AI draft.
  v_timing := to_char(p_date, 'FMDay FMDD FMMonth YYYY')
    || case v_part when 'any' then '' when 'sunset' then ', around sunset' else ', ' || v_part end
    || coalesce(', or ' || to_char(v_backup, 'FMDay FMDD FMMonth YYYY'), '')
    || ' (a request, not confirmed yet)';

  insert into public.chat_leads (name, email, phone, service, location, timing, details, site, channel)
  values (v_name, v_email, nullif(left(trim(coalesce(p_phone, '')), 40), ''),
          nullif(left(trim(coalesce(p_service, '')), 80), ''), v_place, v_timing, v_details, 'ascotvisuals', 'booking')
  returning id into v_lead;

  insert into public.shoot_requests (lead_id, shoot_date, backup_date, part_of_day)
  values (v_lead, p_date, v_backup, v_part);
end;
$$;

-- ---------- You confirm it ----------
-- Turns an enquiry into a shoot in one go: the client (found by email, or added), the project
-- with its date, and the enquiry marked as answered. Either all of it happens or none of it.
-- Works for any enquiry, not only date requests. Runs with your own permissions.
create or replace function public.book_shoot(
  p_lead uuid, p_date date, p_time text, p_place text,
  p_title text, p_code text, p_status text, p_steps jsonb
)
returns uuid
language plpgsql volatile security invoker set search_path = ''
as $$
declare
  v_lead    public.chat_leads;
  v_client  uuid;
  v_project uuid;
begin
  if not public.is_admin() then raise exception 'Log in to the dashboard first'; end if;
  if p_date is null then raise exception 'Choose the shoot date'; end if;

  select * into v_lead from public.chat_leads where id = p_lead for update;
  if not found then raise exception 'That enquiry no longer exists'; end if;

  -- Already booked, for example by pressing the button twice: give back the same shoot.
  select r.project_id into v_project from public.shoot_requests r
  where r.lead_id = p_lead and r.status = 'confirmed' and r.project_id is not null;
  if v_project is not null then return v_project; end if;

  select c.id into v_client from public.clients c
  where lower(trim(c.email)) = lower(trim(v_lead.email))
  order by c.created_at limit 1;
  if v_client is null then
    insert into public.clients (name, email, phone)
    values (v_lead.name, trim(v_lead.email), v_lead.phone)
    returning id into v_client;
  end if;

  insert into public.projects (client_id, code, title, current_status, steps, job_date, job_time, job_location)
  values (v_client, upper(trim(p_code)), trim(p_title), p_status, p_steps, p_date,
          nullif(trim(coalesce(p_time, '')), ''), nullif(trim(coalesce(p_place, '')), ''))
  returning id into v_project;

  insert into public.shoot_requests (lead_id, shoot_date, status, project_id, decided_at)
  values (p_lead, p_date, 'confirmed', v_project, now())
  on conflict (lead_id) do update set status = 'confirmed', project_id = excluded.project_id, decided_at = now();

  update public.chat_leads set status = 'replied' where id = p_lead and status = 'new';
  return v_project;
end;
$$;

-- ---------- The shoot date in the client portal ----------
-- Clients see the town and the first half of the postcode. Street, house and unit names are
-- left out, because anyone holding the project code can open the portal.
--   "Rose Cottage, 14 High Street, Sunninghill, SL5 9NE"  ->  "Sunninghill, SL5"
create or replace function public.shoot_area(p_place text)
returns text
language plpgsql immutable set search_path = ''
as $$
declare
  whole_code constant text := '\m([a-z]{1,2}[0-9][0-9a-z]?)\s*[0-9][a-z]{2}\M';   -- SL5 9NE
  half_code  constant text := '\m([a-z]{1,2}[0-9][0-9a-z]?)\s*$';                  -- SL5, at the end
  v_half text;
  v_town text;
begin
  v_half := upper(coalesce((regexp_match(p_place, whole_code, 'i'))[1], (regexp_match(p_place, half_code, 'i'))[1]));

  -- The town is the last part between commas that isn't an address line or a county.
  select trim(t.part) into v_town
  from regexp_split_to_table(
    regexp_replace(regexp_replace(p_place, whole_code, '', 'gi'), half_code, '', 'i'), '[,\n]'
  ) with ordinality as t(part, n)
  where trim(t.part) <> ''
    and t.part !~ '[0-9]'
    and t.part !~* '\m(road|rd|street|lane|avenue|close|drive|crescent|court|gardens|mews|terrace|house|cottage|farm|barn|lodge|villa|flat|apartment|unit|plot)\M'
    and lower(trim(t.part)) not in ('uk', 'united kingdom', 'england', 'berkshire', 'surrey', 'hampshire', 'oxfordshire', 'buckinghamshire')
  order by t.n desc
  limit 1;

  return nullif(concat_ws(', ', v_town, v_half), '');
end;
$$;

-- Finds the project through get_project_by_code, so any limit on wrong codes there covers this too.
create or replace function public.get_shoot_by_code(p_code text)
returns json
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_code text := public.get_project_by_code(p_code) ->> 'code';
begin
  return (
    select json_build_object(
      'date', p.job_date,
      'time', nullif(trim(p.job_time), ''),
      -- The client's own words usually name the town, where the project may only have the postcode.
      'area', coalesce(
        (select public.shoot_area(l.location)
         from public.shoot_requests r join public.chat_leads l on l.id = r.lead_id
         where r.project_id = p.id
           and strpos(replace(lower(l.location), ' ', ''), replace(lower(p.job_location), ' ', '')) > 0
         limit 1),
        public.shoot_area(p.job_location)
      ),
      'windLimitMph', (select a.wind_limit_mph from public.automation_settings a where a.id = 1)
    )
    from public.projects p
    where p.code = v_code and p.job_date is not null
  );
end;
$$;

-- ---------- Permissions (newer Supabase projects don't grant these by default) ----------
revoke all on public.booking_settings, public.booking_days, public.shoot_requests from anon;
grant select, insert, update, delete on public.booking_settings, public.booking_days, public.shoot_requests to authenticated;
grant select, insert, update, delete on public.booking_settings, public.booking_days, public.shoot_requests to service_role;
grant select, insert, update, delete on public.projects, public.clients to authenticated;
grant select, insert, update, delete on public.projects to service_role;
grant select, update, delete on public.chat_leads to authenticated;

revoke all on function public.free_shoot_dates() from public, anon, authenticated;
revoke all on function public.shoot_area(text) from public, anon, authenticated;
revoke all on function public.get_free_dates() from public;
revoke all on function public.get_shoot_by_code(text) from public;
revoke all on function public.request_shoot(date, text, text, text, date, text, text, text, text) from public;
revoke all on function public.book_shoot(uuid, date, text, text, text, text, text, jsonb) from public, anon;

grant execute on function public.free_shoot_dates() to service_role;
grant execute on function public.shoot_area(text) to service_role;
grant execute on function public.get_free_dates() to anon, authenticated, service_role;
grant execute on function public.get_shoot_by_code(text) to anon, authenticated, service_role;
grant execute on function public.request_shoot(date, text, text, text, date, text, text, text, text) to anon, authenticated, service_role;
grant execute on function public.book_shoot(uuid, date, text, text, text, text, text, jsonb) to authenticated, service_role;

notify pgrst, 'reload schema';

select 'Done. Open the Calendar tab in your dashboard, set your usual days and switch on date requests.' as shoot_booking;
