-- ============================================================
--  Update 4: keep every conversation from the ascotvisuals website chat
--  Paste this whole file into Supabase > SQL Editor > New query and press Run.
--  It is safe to run more than once.
-- ============================================================

create table if not exists public.chat_conversations (
  id            uuid primary key,              -- made by the visitor's browser, one per chat
  transcript    jsonb not null default '[]'::jsonb,
  message_count integer not null default 0,
  has_lead      boolean not null default false, -- they left their details (see Enquiries)
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

alter table public.chat_conversations enable row level security;

-- Only you can read them. The chat function writes them with the server key.
grant select, delete on public.chat_conversations to authenticated;
grant select, insert, update on public.chat_conversations to service_role;

drop policy if exists "admin manages chat conversations" on public.chat_conversations;
create policy "admin manages chat conversations" on public.chat_conversations
  for all using (public.is_admin()) with check (public.is_admin());

-- In case update 3 was run before this line was added to it.
grant insert, select on public.chat_leads to service_role;

notify pgrst, 'reload schema';
