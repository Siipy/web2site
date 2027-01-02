-- ============================================================
--  Update: photos you remove in the dashboard are really deleted, and the buttons in the
--  Automations tab work on newer Supabase projects.
--  Paste this whole file into Supabase > SQL Editor > New query and press Run.
--  It is safe to run more than once.
-- ============================================================

-- Supabase only deletes a file for someone who is also allowed to see it. That rule was missing, so
-- removing a photo took it off the page but left the file online for anyone who had its address.
drop policy if exists "admin sees gallery files" on storage.objects;
create policy "admin sees gallery files" on storage.objects
  for select using (bucket_id = 'gallery' and public.is_admin());

-- Preview, Run and Test in the Automations tab check that your login is on this list. Newer Supabase
-- projects need that allowed in so many words, or the buttons say "permission denied for table admins".
grant select on public.admins to service_role;

-- Lists the files left behind: ones the dashboard uploaded that no photo or project links to any more,
-- not even in a step, payment or "Download all" link.
-- Delete them in Storage > gallery. An empty list means there's nothing to do.
select o.name as leftover_file, o.created_at
from storage.objects o
where o.bucket_id = 'gallery'
  and o.name ~ '(^|/)[0-9]{13}-[a-z0-9]+-[a-z0-9-]+\.[a-z0-9]+$'
  and not exists (select 1 from public.gallery_items g where strpos(to_jsonb(g)::text, o.name) > 0)
  and not exists (select 1 from public.projects p where strpos(to_jsonb(p)::text, o.name) > 0)
order by o.name;
