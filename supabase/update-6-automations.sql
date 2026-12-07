-- ============================================================
--  Update 6: automatic emails
--    1. unpaid invoice reminders (3, 7 and 14 days after the payment link was added)
--    2. review requests (a few days after a project is finished and paid)
--    3. weather and airspace alerts to you, 48 hours before a shoot
--  Paste this whole file into Supabase > SQL Editor > New query and press Run.
--  It is safe to run more than once. Everything starts switched OFF:
--  turn each one on in the dashboard's Automations tab.
-- ============================================================

-- ---------- Projects: shoot date/location and the dates the automations need ----------
alter table public.projects add column if not exists job_date             date;        -- the shoot day
alter table public.projects add column if not exists job_location         text;        -- postcode or place, for the weather check
alter table public.projects add column if not exists auto_emails          boolean not null default true;  -- untick to never email this client automatically
alter table public.projects add column if not exists payment_requested_at timestamptz; -- when the payment link was added (reminders count from here)
alter table public.projects add column if not exists paid_at              timestamptz;
alter table public.projects add column if not exists delivered_at         timestamptz; -- when every step was marked done

-- Fill those dates in automatically whenever a project is saved.
create or replace function public.projects_automation_dates()
returns trigger
language plpgsql
as $$
declare
  all_done boolean := jsonb_typeof(new.steps) = 'array'
                      and jsonb_array_length(new.steps) > 0
                      and not exists (select 1 from jsonb_array_elements(new.steps) s where coalesce(s ->> 'status', '') <> 'completed');
  old_url text := case when tg_op = 'UPDATE' then coalesce(old.payment_url, '') else '' end;
begin
  if coalesce(new.payment_url, '') = '' then
    new.payment_requested_at := null;
  elsif new.payment_url <> old_url then
    new.payment_requested_at := now();   -- a new link restarts the reminder clock
  end if;

  if new.paid and new.paid_at is null then new.paid_at := now(); end if;
  if not new.paid then new.paid_at := null; end if;

  if all_done and new.delivered_at is null then new.delivered_at := now(); end if;
  if not all_done then new.delivered_at := null; end if;
  return new;
end;
$$;

drop trigger if exists projects_automation_dates on public.projects;
create trigger projects_automation_dates
  before insert or update on public.projects
  for each row execute function public.projects_automation_dates();

-- Existing projects: start the reminder clock today (so nobody gets a "14 days overdue" email
-- the moment you switch reminders on), and date finished projects by their last update.
update public.projects set payment_requested_at = now()
  where coalesce(payment_url, '') <> '' and payment_requested_at is null and not paid;
update public.projects set paid_at = updated_at where paid and paid_at is null;
update public.projects p set delivered_at = p.updated_at
  where p.delivered_at is null
    and jsonb_typeof(p.steps) = 'array' and jsonb_array_length(p.steps) > 0
    and not exists (select 1 from jsonb_array_elements(p.steps) s where coalesce(s ->> 'status', '') <> 'completed');

-- ---------- Settings (one row) ----------
create table if not exists public.automation_settings (
  id                    integer primary key default 1 check (id = 1),
  invoice_reminders_on  boolean not null default false,
  review_requests_on    boolean not null default false,
  weather_alerts_on     boolean not null default false,
  google_review_url     text default 'https://g.page/r/CZLmRzFSNue3ECE/review', -- the Google review page clients are sent to
  review_delay_days     integer not null default 3,
  alert_email           text default 'dylan@alcoy.co.uk', -- weather alerts go here; also the reply-to on client emails
  wind_limit_mph        numeric not null default 20,
  gust_limit_mph        numeric not null default 25,
  rain_chance_limit     integer not null default 50,   -- % chance of rain in any hour of the working day
  weather_only_bad      boolean not null default false,-- true: only email when over a limit
  updated_at            timestamptz not null default now()
);
insert into public.automation_settings (id) values (1) on conflict do nothing;

-- ---------- What was sent (so nothing is ever sent twice) ----------
create table if not exists public.automation_log (
  id          uuid primary key default gen_random_uuid(),
  created_at  timestamptz not null default now(),
  kind        text not null,                -- invoice_reminder | review_request | weather_alert | test
  project_id  uuid references public.projects(id) on delete cascade,
  ref         text not null default '',     -- e.g. "3" / "7" / "14" days, or the shoot date
  to_email    text,
  subject     text,
  status      text not null default 'sent', -- sent | failed | skipped
  detail      text
);
create unique index if not exists automation_log_once
  on public.automation_log (kind, project_id, ref) where status = 'sent';
create index if not exists automation_log_recent on public.automation_log (created_at desc);

-- ---------- Private key the daily job uses to call the email function ----------
-- Only the database itself can read this. Nobody has to copy it anywhere.
create table if not exists public.automation_private (
  id      integer primary key default 1 check (id = 1),
  run_key text not null default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')
);
insert into public.automation_private (id) values (1) on conflict do nothing;

-- ---------- Security rules ----------
alter table public.automation_settings enable row level security;
alter table public.automation_log      enable row level security;
alter table public.automation_private  enable row level security;

drop policy if exists "admin manages automation settings" on public.automation_settings;
create policy "admin manages automation settings" on public.automation_settings
  for all using (public.is_admin()) with check (public.is_admin());
drop policy if exists "admin reads automation log" on public.automation_log;
create policy "admin reads automation log" on public.automation_log
  for select using (public.is_admin());
-- automation_private has no policies on purpose: the website can never read it.

revoke all on public.automation_private from anon, authenticated;
grant select, update on public.automation_settings to authenticated;
grant select on public.automation_log to authenticated;
grant select, insert, update on public.automation_settings to service_role;
grant select, insert, update, delete on public.automation_log to service_role;
grant select on public.automation_private to service_role;
grant select, insert, update, delete on public.projects to authenticated;
grant select, insert, update, delete on public.projects to service_role;
grant select on public.clients to service_role;

-- ---------- The daily run: 7am UTC (7am in winter, 8am in summer) ----------
create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

do $$
begin
  perform cron.unschedule('daily-automations');
exception when others then null;   -- wasn't scheduled yet
end $$;

select cron.schedule(
  'daily-automations',
  '0 7 * * *',
  $cron$
  select net.http_post(
    url     := 'https://heeucijwwrmswehrhhyi.supabase.co/functions/v1/admin-automations',
    headers := jsonb_build_object(
                 'Content-Type', 'application/json',
                 'x-run-key', (select run_key from public.automation_private where id = 1)),
    body    := '{"source":"cron"}'::jsonb,
    timeout_milliseconds := 60000
  );
  $cron$
);

notify pgrst, 'reload schema';
