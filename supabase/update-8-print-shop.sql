-- ============================================================
--  Update 8: the print shop (dylanalcoy.com/prints).
--  Paste this whole file into Supabase > SQL Editor > New query and press Run.
--  It is safe to run more than once. It doesn't change your gallery.
-- ============================================================

-- One row for each gallery photo you sell as a print.
create table if not exists public.print_listings (
  id              uuid primary key default gen_random_uuid(),
  gallery_item_id uuid not null unique references public.gallery_items(id) on delete cascade,
  title           text,        -- leave empty to use the gallery title
  title_fr        text,        -- French title (optional)
  story           text,        -- a line or two about the photo
  story_fr        text,        -- the same in French (optional)
  edition_size    integer check (edition_size is null or edition_size > 0),  -- empty = open edition
  sizes           jsonb   not null default '[]'::jsonb,   -- [{label, price, url}] url = Stripe payment link
  published       boolean not null default true,
  priority        integer not null default 100,           -- lower shows first
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

alter table public.print_listings enable row level security;

drop policy if exists "admin manages prints" on public.print_listings;
create policy "admin manages prints" on public.print_listings
  for all using (public.is_admin()) with check (public.is_admin());

-- The Prints page reads everything it needs through this one function:
-- only listings marked "show" whose gallery photo is also showing.
create or replace function public.get_prints()
returns json
language sql stable security definer set search_path = public
as $$
  select coalesce(json_agg(json_build_object(
    'id', p.id,
    'title', coalesce(nullif(p.title, ''), g.title),
    'titleFr', nullif(p.title_fr, ''),
    'story', coalesce(nullif(p.story, ''), g.description),
    'storyFr', nullif(p.story_fr, ''),
    'editionSize', p.edition_size,
    'sizes', p.sizes,
    'src', g.src,
    'thumb', coalesce(g.thumbnail, g.src)
  ) order by p.priority, p.created_at desc), '[]'::json)
  from public.print_listings p
  join public.gallery_items g on g.id = p.gallery_item_id
  where p.published and g.published and g.category = 'photo';
$$;

-- ---------- Permissions (newer Supabase projects don't grant these by default) ----------
grant select, insert, update, delete on public.print_listings to authenticated;
grant select, insert, update, delete on public.print_listings to service_role;
revoke all on function public.get_prints() from public;
grant execute on function public.get_prints() to anon, authenticated, service_role;

notify pgrst, 'reload schema';
