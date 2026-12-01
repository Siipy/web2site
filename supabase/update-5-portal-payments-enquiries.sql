-- ============================================================
--  Update 5: delivery galleries and payment links in the Client Portal,
--  and portfolio contact-form enquiries in the Enquiries tab.
--  Paste this whole file into Supabase > SQL Editor > New query and press Run.
--  It is safe to run more than once.
-- ============================================================

-- ---------- Projects: payment link + delivery gallery ----------
alter table public.projects add column if not exists payment_url    text;     -- e.g. a Stripe payment link
alter table public.projects add column if not exists payment_label  text;     -- button text, e.g. "Pay deposit"
alter table public.projects add column if not exists payment_amount text;     -- shown as typed, e.g. "£150"
alter table public.projects add column if not exists paid           boolean not null default false;
alter table public.projects add column if not exists delivery       jsonb   not null default '[]'::jsonb;  -- [{src, thumb, title}]
alter table public.projects add column if not exists download_url   text;     -- "Download all" link (WeTransfer, Drive, Dropbox…)

-- The Client Portal looks up ONE project by its exact code, now with payment and photos.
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
    'updatedAt', p.updated_at,
    'payment', case when p.payment_url is null or p.payment_url = '' then null else json_build_object(
        'url', p.payment_url,
        'label', coalesce(nullif(p.payment_label, ''), 'Pay now'),
        'amount', p.payment_amount,
        'paid', p.paid
    ) end,
    'delivery', p.delivery,
    'downloadUrl', p.download_url
  )
  from public.projects p
  left join public.clients c on c.id = p.client_id
  where upper(p.code) = upper(trim(p_code))
  limit 1;
$$;

revoke all on function public.get_project_by_code(text) from public;
grant execute on function public.get_project_by_code(text) to anon, authenticated;

-- ---------- Enquiries: which site, and chat or contact form ----------
-- (chat_leads comes from update 3. "site" already exists there; this adds "channel".)
alter table public.chat_leads add column if not exists channel text not null default 'chat';

-- The portfolio contact form saves its enquiries here too, through this one checked door.
-- Visitors can't read anything back, and there's a cap of 30 form enquiries an hour.
create or replace function public.submit_enquiry(
  p_site text, p_name text, p_email text, p_message text,
  p_phone text default null, p_service text default null
)
returns void
language plpgsql volatile security definer set search_path = public
as $$
begin
  if p_site not in ('dylanalcoy', 'ascotvisuals') then raise exception 'unknown site'; end if;
  if coalesce(length(trim(p_name)), 0) not between 1 and 120 then raise exception 'name'; end if;
  if coalesce(length(trim(p_email)), 0) > 200 or trim(coalesce(p_email, '')) !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'email'; end if;
  if coalesce(length(trim(p_message)), 0) not between 1 and 5000 then raise exception 'message'; end if;
  if (select count(*) from public.chat_leads where channel = 'form' and created_at > now() - interval '1 hour') >= 30 then
    raise exception 'too many enquiries, try again later';
  end if;
  insert into public.chat_leads (name, email, phone, service, details, site, channel)
  values (trim(p_name), trim(p_email), nullif(left(trim(coalesce(p_phone, '')), 40), ''),
          nullif(left(trim(coalesce(p_service, '')), 80), ''), trim(p_message), p_site, 'form');
end;
$$;

revoke all on function public.submit_enquiry(text, text, text, text, text, text) from public;
grant execute on function public.submit_enquiry(text, text, text, text, text, text) to anon, authenticated;

-- ---------- Permissions (newer Supabase projects don't grant these by default) ----------
grant select, insert, update, delete on public.projects to authenticated;
grant select, insert, update, delete on public.projects to service_role;
grant select, update, delete on public.chat_leads to authenticated;
grant select, insert, update on public.chat_leads to service_role;
grant execute on function public.get_project_by_code(text) to service_role;
grant execute on function public.submit_enquiry(text, text, text, text, text, text) to service_role;

notify pgrst, 'reload schema';
