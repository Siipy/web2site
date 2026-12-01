-- ============================================================
--  Update 3: enquiries from the ascotvisuals website chat
--  Paste this whole file into Supabase > SQL Editor > New query and press Run.
--  It is safe to run more than once.
-- ============================================================

-- ---------- Enquiries the chat collects ----------
create table if not exists public.chat_leads (
  id         uuid primary key default gen_random_uuid(),
  name       text not null,
  email      text not null,
  phone      text,
  service    text,
  location   text,
  timing     text,
  details    text,
  transcript jsonb not null default '[]'::jsonb,   -- the chat that led to it
  site       text not null default 'ascotvisuals',
  status     text not null default 'new' check (status in ('new', 'replied', 'closed')),
  created_at timestamptz not null default now()
);

-- ---------- Daily message counter (keeps OpenAI spending capped) ----------
create table if not exists public.chat_usage (
  day    date not null default current_date,
  bucket text not null,            -- 'site' for the whole site, or an anonymous visitor id
  count  integer not null default 0,
  primary key (day, bucket)
);

alter table public.chat_leads enable row level security;
alter table public.chat_usage enable row level security;

-- Only you can see and manage enquiries. The chat itself saves them with the server key.
grant select, update, delete on public.chat_leads to authenticated;
-- The chat function saves enquiries with the server key (newer projects don't grant this by default).
grant insert, select on public.chat_leads to service_role;
grant select on public.chat_usage to authenticated;

drop policy if exists "admin manages chat leads" on public.chat_leads;
create policy "admin manages chat leads" on public.chat_leads
  for all using (public.is_admin()) with check (public.is_admin());
drop policy if exists "admin reads chat usage" on public.chat_usage;
create policy "admin reads chat usage" on public.chat_usage
  for select using (public.is_admin());

-- Adds one to today's count, unless the limit is already reached (then returns false).
create or replace function public.chat_take_slot(p_bucket text, p_limit integer)
returns boolean
language plpgsql security definer set search_path = public
as $$
declare
  taken boolean;
begin
  insert into public.chat_usage as u (day, bucket, count)
  values (current_date, p_bucket, 1)
  on conflict (day, bucket) do update set count = u.count + 1
    where u.count < p_limit
  returning true into taken;

  -- Tidy up: forget visitor counts older than a week.
  delete from public.chat_usage where day < current_date - 7 and bucket <> 'site';

  return coalesce(taken, false);
end;
$$;

revoke all on function public.chat_take_slot(text, integer) from public, anon, authenticated;
grant execute on function public.chat_take_slot(text, integer) to service_role;

-- Make the new tables and function visible to the website straight away.
notify pgrst, 'reload schema';
