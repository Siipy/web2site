-- ============================================================
--  Update 7: AI reply drafts (with quotes) for enquiries
--  Paste this whole file into Supabase > SQL Editor > New query and press Run.
--  It is safe to run more than once. Run updates 3 and 5 first.
--
--  What it adds:
--   - price_list:   your private prices. Only you (and the reply function) can read them.
--                   They are never shown on the website.
--   - ai_settings:  on/off switches and wording for the auto-replies (one row).
--   - lead_replies: the AI's draft reply for each enquiry, and what you sent.
--   - a trigger that asks the "enquiry-reply" function to draft a reply
--     (and send the optional holding email) whenever a new enquiry arrives.
-- ============================================================

-- ---------- Your price list (private) ----------
create table if not exists public.price_list (
  id         uuid primary key default gen_random_uuid(),
  category   text not null default 'Other',
  name       text not null,
  unit       text not null default 'each' check (unit in ('each', 'per hour', 'per mile', 'per visit', 'per month', 'percent')),
  price      numeric(10, 2) not null default 0,     -- for 'percent', the percentage (e.g. 25 = +25%, -10 = 10% off)
  notes      text,                                  -- what's included; the AI reads this
  sort       integer not null default 100,
  active     boolean not null default true,
  updated_at timestamptz not null default now()
);

-- ---------- Settings for the auto-replies (always one row, id = 1) ----------
create table if not exists public.ai_settings (
  id              integer primary key default 1 check (id = 1),
  auto_draft      boolean not null default true,    -- draft a reply as soon as an enquiry lands
  holding_ack     boolean not null default true,    -- send the short "thanks, I'll be in touch" email straight away
  holding_subject text not null default 'Thanks for your enquiry',
  holding_text    text not null default E'Hi {name},\n\nThanks for getting in touch. I''ve got your enquiry and I''ll come back to you with the details and a quote, usually within a day.\n\nDylan',
  reply_to        text not null default 'dylan@alcoy.co.uk',
  signature       text not null default E'Dylan\nascotvisuals · drone photography and film, Ascot\ndylan@alcoy.co.uk',
  pricing_rules   text not null default E'Prices are estimates until the details are confirmed.\nMinimum call-out is £150, which covers travel up to 25 miles from Ascot. Beyond that, travel is charged per mile.\nA 25-50% deposit secures the date, paid through the client portal.\nRestricted airspace (Heathrow, Windsor) can add a surcharge; say we will confirm after checking the location.',
  extra_info      text not null default '',         -- availability, holidays, anything the AI should know this week
  daily_limit     integer not null default 30,      -- most AI drafts per day (keeps OpenAI spend capped)
  updated_at      timestamptz not null default now()
);
insert into public.ai_settings (id) values (1) on conflict do nothing;

-- ---------- Draft and sent replies, one per enquiry ----------
create table if not exists public.lead_replies (
  lead_id      uuid primary key references public.chat_leads(id) on delete cascade,
  state        text not null default 'pending' check (state in ('pending', 'drafting', 'ready', 'failed', 'sent')),
  subject      text,
  body         text,
  quote        jsonb,               -- {items:[{name, qty, unit, price, amount}], total, assumptions}
  error        text,
  ack_sent_at  timestamptz,
  sent_at      timestamptz,
  sent_to      text,
  updated_at   timestamptz not null default now()
);

alter table public.price_list   enable row level security;
alter table public.ai_settings  enable row level security;
alter table public.lead_replies enable row level security;

drop policy if exists "admin manages prices" on public.price_list;
create policy "admin manages prices" on public.price_list
  for all using (public.is_admin()) with check (public.is_admin());
drop policy if exists "admin manages ai settings" on public.ai_settings;
create policy "admin manages ai settings" on public.ai_settings
  for all using (public.is_admin()) with check (public.is_admin());
drop policy if exists "admin manages lead replies" on public.lead_replies;
create policy "admin manages lead replies" on public.lead_replies
  for all using (public.is_admin()) with check (public.is_admin());

-- No grants to anon: visitors can never read prices, settings or replies.
grant select, insert, update, delete on public.price_list   to authenticated;
grant select, update                 on public.ai_settings  to authenticated;
grant select, insert, update, delete on public.lead_replies to authenticated;
grant select, insert, update, delete on public.price_list   to service_role;
grant select, insert, update         on public.ai_settings  to service_role;
grant select, insert, update, delete on public.lead_replies to service_role;
grant select, update                 on public.chat_leads   to service_role;

-- ---------- Starting prices (editable defaults, from the pricing research) ----------
-- Only added if the price list is empty, so running this file again never overwrites your edits.
insert into public.price_list (category, name, unit, price, notes, sort)
select * from (values
  ('Property',     'Aerial Essentials',                     'each',      195,  '10-15 edited drone stills, delivered next day.', 10),
  ('Property',     'Aerial + Film',                         'each',      395,  '20 edited stills, a 60-90 second aerial film and a vertical cut for Reels.', 11),
  ('Property',     'Signature',                             'each',      695,  'Stills, a 2-3 minute film, a twilight set and an agent-branded version.', 12),
  ('Construction', 'Progress visit (one-off)',              'per visit', 350,  'Fixed angles each visit and a dated gallery in the client portal.', 20),
  ('Construction', 'Progress visit (monthly plan)',         'per visit', 275,  'Monthly visits, 6-month minimum, time-lapse at handover.', 21),
  ('Construction', 'Progress visit (fortnightly plan)',     'per visit', 240,  'Visits every two weeks.', 22),
  ('Events',       'Event coverage, half day',              'each',      450,  'Corporate, race days, weddings. Raw footage and selected stills.', 30),
  ('Events',       'Event coverage, full day',              'each',      850,  'Corporate, race days, weddings. Raw footage and selected stills.', 31),
  ('Events',       'Edited highlight film',                 'each',      350,  'Add-on to event coverage.', 32),
  ('Brands',       'Brand / commercial shoot, half day',    'each',      600,  'Stills and footage for brands and businesses.', 40),
  ('Brands',       'Brand / commercial shoot, full day',    'each',      1100, 'Stills and footage for brands and businesses.', 41),
  ('Brands',       'Paid-ads licence',                      'percent',   25,   'Add when the footage will be used in paid adverts.', 42),
  ('General',      'Drone time, hourly',                    'per hour',  100,  'For jobs that do not fit a package. 2-hour minimum.', 50),
  ('Add-ons',      'Extra edited stills',                   'each',      6,    'Per extra photo.', 60),
  ('Add-ons',      'Vertical social cut',                   'each',      75,   '9:16 edit for Reels, TikTok or Shorts.', 61),
  ('Add-ons',      'Virtual twilight',                      'each',      45,   'Per image.', 62),
  ('Add-ons',      'Extra round of edits',                  'each',      50,   NULL, 63),
  ('Add-ons',      'Raw footage',                           'each',      100,  'All the unedited clips.', 64),
  ('Add-ons',      'Rush delivery (same day / 24 hours)',   'percent',   50,   'Only when they need it faster than usual.', 65),
  ('Add-ons',      'Weekend or bank holiday',               'percent',   25,   'Only when the job is on a weekend or bank holiday.', 66),
  ('Add-ons',      'Restricted airspace work',              'each',      100,  'Heathrow and Windsor zones, permissions and extra planning.', 67),
  ('Travel',       'Travel beyond 25 miles from Ascot',     'per mile',  0.50, 'Count only the miles beyond the first 25, one way.', 70),
  ('Plans',        'Estate agent plan (4 shoots a month)',  'percent',   -10,  'Discount for agents booking 4 property shoots a month.', 80),
  ('Plans',        'Venue or brand plan',                   'per month', 450,  '1 shoot a month plus 4 social edits.', 81)
) as v(category, name, unit, price, notes, sort)
where not exists (select 1 from public.price_list);

-- ---------- When an enquiry lands, ask the function to draft a reply ----------
create extension if not exists pg_net with schema extensions;

create or replace function public.lead_reply_kickoff()
returns trigger
language plpgsql security definer set search_path = public, extensions
as $$
begin
  insert into public.lead_replies (lead_id, state) values (new.id, 'pending') on conflict do nothing;
  if exists (select 1 from public.ai_settings where id = 1 and (auto_draft or holding_ack)) then
    -- Sent after the enquiry is saved. The function only acts on enquiries still marked 'pending'.
    perform net.http_post(
      url := 'https://heeucijwwrmswehrhhyi.supabase.co/functions/v1/enquiry-reply',
      body := jsonb_build_object('action', 'auto', 'lead_id', new.id),
      headers := '{"Content-Type": "application/json"}'::jsonb,
      timeout_milliseconds := 10000
    );
  end if;
  return new;
exception when others then
  return new;   -- never lose an enquiry because of the auto-reply
end;
$$;

drop trigger if exists lead_reply_kickoff on public.chat_leads;
create trigger lead_reply_kickoff after insert on public.chat_leads
  for each row execute function public.lead_reply_kickoff();

revoke all on function public.lead_reply_kickoff() from public, anon, authenticated;

notify pgrst, 'reload schema';
