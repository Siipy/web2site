-- ============================================================
--  Update 9: emails to hello@ascotphotography.uk become enquiries
--  Paste this whole file into Supabase > SQL Editor > New query and press Run.
--  It is safe to run more than once. Run updates 3, 5 and 7 first.
--
--  What it adds:
--   - inbound_emails: a log of every email the inbox webhook receives and what it did
--                     (enquiry, follow-up, skipped as spam or automatic, limit reached).
--                     It also stops the same email being handled twice.
--   - ai_settings.email_auto_reply: the on/off switch for the AI's first reply to emails.
--  Enquiries from email go into the same chat_leads table, with channel = 'email'.
-- ============================================================

create table if not exists public.inbound_emails (
  id           uuid primary key default gen_random_uuid(),
  resend_id    text not null unique,        -- Resend's id for the received email
  from_email   text,
  from_name    text,
  subject      text,
  outcome      text not null default 'received',   -- enquiry, follow-up, spam, automatic, own address, limit, failed
  note         text,
  lead_id      uuid references public.chat_leads(id) on delete set null,
  replied_at   timestamptz,                 -- when the AI's first reply went out
  forwarded_at timestamptz,                 -- when the copy went to Dylan
  created_at   timestamptz not null default now()
);
create index if not exists inbound_emails_from_idx on public.inbound_emails (lower(from_email), created_at desc);

alter table public.ai_settings add column if not exists email_auto_reply boolean not null default true;

alter table public.inbound_emails enable row level security;
drop policy if exists "admin manages inbound emails" on public.inbound_emails;
create policy "admin manages inbound emails" on public.inbound_emails
  for all using (public.is_admin()) with check (public.is_admin());

-- ---------- Permissions (newer Supabase projects don't grant these by default) ----------
grant select, delete                 on public.inbound_emails to authenticated;
grant select, insert, update         on public.inbound_emails to service_role;
grant select, insert, update         on public.chat_leads     to service_role;
grant select, insert, update         on public.lead_replies   to service_role;
grant select                         on public.ai_settings    to service_role;
grant select, update                 on public.ai_settings    to authenticated;
grant execute on function public.chat_take_slot(text, integer) to service_role;

notify pgrst, 'reload schema';
