-- ============================================================
--  Dylan Alcoy site: database setup for the admin dashboard
--  Paste this whole file into Supabase > SQL Editor > New query,
--  change the email on the line marked  >>> CHANGE ME <<<,
--  then press Run. It is safe to run more than once.
-- ============================================================

-- ---------- Who is allowed into the dashboard ----------
create table if not exists public.admins (
  email text primary key
);

-- >>> CHANGE ME <<<  put the email you will log in with here
insert into public.admins (email) values ('you@example.com')
on conflict do nothing;

create or replace function public.is_admin()
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.admins
    where lower(email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  );
$$;

-- ---------- Gallery ----------
create table if not exists public.gallery_items (
  id          uuid primary key default gen_random_uuid(),
  title       text not null,
  description text,
  category    text not null default 'photo' check (category in ('photo', 'video')),
  src         text not null,             -- photo URL, or video URL for videos
  thumbnail   text,                      -- cover image for videos; small grid copy for photos
  priority    integer not null default 100,  -- lower shows first
  published   boolean not null default true,
  created_at  timestamptz not null default now()
);

-- ---------- Clients ----------
create table if not exists public.clients (
  id         uuid primary key default gen_random_uuid(),
  name       text not null,
  email      text,
  phone      text,
  notes      text,
  created_at timestamptz not null default now()
);

-- ---------- Projects (what the Client Portal shows) ----------
create table if not exists public.projects (
  id             uuid primary key default gen_random_uuid(),
  client_id      uuid references public.clients(id) on delete set null,
  code           text not null unique,      -- the tracking code you give the client
  title          text not null,             -- name shown in the Client Portal
  current_status text,
  steps          jsonb not null default '[]'::jsonb,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

-- Let the website talk to these tables (the rules below still decide what each person may do).
grant select on public.gallery_items to anon;
grant select, insert, update, delete on public.gallery_items, public.clients, public.projects to authenticated;
grant select on public.admins to authenticated, service_role;

-- ---------- Security rules ----------
alter table public.admins        enable row level security;
alter table public.gallery_items enable row level security;
alter table public.clients       enable row level security;
alter table public.projects      enable row level security;

drop policy if exists "admins read own list" on public.admins;
create policy "admins read own list" on public.admins
  for select using (public.is_admin());

-- Anyone can see published gallery items; only you can change them.
drop policy if exists "public sees published gallery" on public.gallery_items;
create policy "public sees published gallery" on public.gallery_items
  for select using (published or public.is_admin());
drop policy if exists "admin manages gallery" on public.gallery_items;
create policy "admin manages gallery" on public.gallery_items
  for all using (public.is_admin()) with check (public.is_admin());

-- Clients and projects are private to you.
drop policy if exists "admin manages clients" on public.clients;
create policy "admin manages clients" on public.clients
  for all using (public.is_admin()) with check (public.is_admin());
drop policy if exists "admin manages projects" on public.projects;
create policy "admin manages projects" on public.projects
  for all using (public.is_admin()) with check (public.is_admin());

-- The Client Portal can look up ONE project, only by its exact code.
create or replace function public.get_project_by_code(p_code text)
returns json
language sql stable security definer set search_path = public
as $$
  select json_build_object(
    'code', p.code,
    'clientName', coalesce(c.name, p.title),
    'projectName', p.title,
    'currentStatus', p.current_status,
    'steps', p.steps,
    'updatedAt', p.updated_at
  )
  from public.projects p
  left join public.clients c on c.id = p.client_id
  where upper(p.code) = upper(trim(p_code))
  limit 1;
$$;

revoke all on function public.get_project_by_code(text) from public;
grant execute on function public.get_project_by_code(text) to anon, authenticated;

-- ---------- Photo storage ----------
insert into storage.buckets (id, name, public)
values ('gallery', 'gallery', true)
on conflict (id) do nothing;

-- Supabase only deletes a file for someone who is also allowed to see it.
drop policy if exists "admin sees gallery files" on storage.objects;
create policy "admin sees gallery files" on storage.objects
  for select using (bucket_id = 'gallery' and public.is_admin());
drop policy if exists "admin uploads gallery files" on storage.objects;
create policy "admin uploads gallery files" on storage.objects
  for insert with check (bucket_id = 'gallery' and public.is_admin());
drop policy if exists "admin edits gallery files" on storage.objects;
create policy "admin edits gallery files" on storage.objects
  for update using (bucket_id = 'gallery' and public.is_admin());
drop policy if exists "admin deletes gallery files" on storage.objects;
create policy "admin deletes gallery files" on storage.objects
  for delete using (bucket_id = 'gallery' and public.is_admin());

-- ---------- Bring over what is on the site today (only if empty) ----------
insert into public.gallery_items (title, category, src, thumbnail, priority)
select * from (values
  ('Mountain Landscape - 2025', 'photo', 'https://lh3.googleusercontent.com/d/132NFYG6BvFY8foy_OofHj0cnwyo3hpbt', null, 10),
  ('Chalk Horse - 2024', 'video', 'https://ia801502.us.archive.org/24/items/0333_20250505/0333.mp4', 'https://lh3.googleusercontent.com/d/1hIFDmfV2TrZK6j2ENrT4Y7xlYuLsVRl2', 20),
  ('Temple - 2024', 'photo', 'https://archive.org/download/httpsarchive.orgdownloadwb2-0296dji_0296.png/DJI_0317.png', null, 30),
  ('Sunninghill Village Barbers - 2026', 'photo', 'https://villagebarbers.s3.eu-north-1.amazonaws.com/Initial-Photo-Gallery-WM5mb/VillageB-WM-8.JPG', null, 40),
  ('Coast - 2025', 'photo', 'https://lh3.googleusercontent.com/d/1Kk9quq-AbN6vVwiWTyCWEwpL0ATkf1Vf', null, 50),
  ('Temple', 'video', 'https://ia601205.us.archive.org/13/items/0505_20250505_20250505/0505.mp4', 'https://lh3.googleusercontent.com/d/1b3TKmvPvk9O-o4FxqIPco6hWTi-t4K07', 60),
  ('Uffington Castle', 'photo', 'https://lh3.googleusercontent.com/d/1rn9agTGPCUsY3ffemDkj_z8hvx22gj11', null, 70),
  ('Countryside', 'photo', 'https://lh3.googleusercontent.com/d/1oL-9UZZSReYd29v6-HfGlmzNyjV5Zigg', null, 80),
  ('Countryside', 'photo', 'https://lh3.googleusercontent.com/d/1MEDlVQIK8ntJXN1Gxbqw9Q4fmK0S0e4t', null, 90),
  ('Scottish coast', 'photo', 'https://lh3.googleusercontent.com/d/1NRkTAA1dadthHB8cFJqNV8JRSsmh8sFb', null, 100),
  ('Bangkok Skyline', 'photo', 'https://lh3.googleusercontent.com/d/1qZZ_jgodaYhPJPr01e_UcF4N399FY1nv', null, 110)
) as v(title, category, src, thumbnail, priority)
where not exists (select 1 from public.gallery_items);

insert into public.clients (name, notes)
select 'Jane - Sunninghill Village Barbers', 'Brought over from the old tracking.json'
where not exists (select 1 from public.clients);

insert into public.projects (client_id, code, title, current_status, steps)
select c.id, 'JANE01', 'Jane - Sunninghill Village Barbers', 'First Hero Image Pack Completed',
$json$[
  {"title":"Shoot Completed","status":"completed","date":"2026-02-28T12:30:00Z","description":"Your session has been completed successfully.","icon":"camera"},
  {"title":"Photo Editing in Progress","status":"completed","date":"2026-03-01T10:15:00Z","description":"We're carefully selecting the best shots from your 1400+ captured images.","icon":"image"},
  {"title":"Draft Gallery Ready","status":"completed","date":"2026-03-01T10:15:00Z","description":"Your preview gallery is ready for review.","icon":"eye","url":"https://dylanalcoy.com/village-barbers-jane","urlLabel":"View Gallery"},
  {"title":"Video Editing","status":"completed","date":"2026-03-01T10:15:00Z","description":"We're carefully selecting the best shots and colour grading them to perfection.","icon":"clapperboard"},
  {"title":"Draft Edit Ready","status":"current","date":"2026-03-01T10:15:00Z","description":"Your preview edit (Rose) is ready for review.","icon":"eye","url":"https://villagebarbers.s3.eu-north-1.amazonaws.com/Rose-Edit/Rose-VillageBarbers.mp4","urlLabel":"View Edit"},
  {"title":"Video Editing","status":"pending","date":null,"description":"We're carefully selecting the best shots and colour grading them to perfection.","icon":"clapperboard"},
  {"title":"Photo Editing in Progress","status":"pending","date":null,"description":"We're carefully selecting the best shots from your 1400+ captured images.","icon":"image"}
]$json$::jsonb
from public.clients c
where c.name = 'Jane - Sunninghill Village Barbers'
  and not exists (select 1 from public.projects where code = 'JANE01')
limit 1;
