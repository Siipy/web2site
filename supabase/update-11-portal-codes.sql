-- ============================================================
--  Update 11: longer codes for the Client Portal
--  Paste this whole file into Supabase > SQL Editor > New query and press Run.
--  It is safe to run more than once. Run update 5 first.
--
--  What it does:
--   - Clients can type their code with or without the dashes.
--   - Short codes (under 10 letters and numbers) are paused for a while after 20 wrong ones in an hour.
--     The codes the dashboard makes now are longer, and are never paused.
--   - Website visitors have no permissions at all on the private tables, on top of the security rules.
--
--  To give an older project a longer code: open it in the dashboard, press "New code",
--  save, then send the client their new link. The old code stops working.
-- ============================================================

-- ---------- When a wrong short code was tried. Nothing about who tried it is kept. ----------
create table if not exists public.portal_misses (
  created_at timestamptz not null default now()
);
alter table public.portal_misses enable row level security;   -- no rules on purpose: only the function below uses it
revoke all on public.portal_misses from anon, authenticated;

-- The Client Portal looks up ONE project by its code. It returns the same details as before.
create or replace function public.get_project_by_code(p_code text)
returns json
language plpgsql volatile security definer set search_path = public
as $$
declare
  typed  text := regexp_replace(upper(coalesce(p_code, '')), '[^A-Z0-9]', '', 'g');
  short  boolean := length(typed) < 10;
  result json;
begin
  if short then
    perform pg_advisory_xact_lock(hashtext('portal_misses'));   -- one at a time, so the count is exact
    delete from portal_misses where created_at < now() - interval '1 hour';
    if (select count(*) from portal_misses) >= 20 then
      raise sqlstate 'PT429' using message = 'Too many wrong codes', hint = 'Please try again later.';
    end if;
  end if;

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
  ) into result
  from projects p
  left join clients c on c.id = p.client_id
  where regexp_replace(upper(p.code), '[^A-Z0-9]', '', 'g') = typed
  limit 1;

  if result is null and short then
    insert into portal_misses default values;
  end if;
  return result;
end;
$$;

revoke all on function public.get_project_by_code(text) from public;
grant execute on function public.get_project_by_code(text) to anon, authenticated, service_role;

-- ---------- Visitors only need the published gallery and the functions, never these tables ----------
do $$
declare
  t text;
begin
  foreach t in array array[
    'admins', 'clients', 'projects', 'chat_leads', 'chat_usage', 'chat_conversations',
    'automation_settings', 'automation_log', 'automation_private',
    'price_list', 'ai_settings', 'lead_replies', 'print_listings', 'inbound_emails'
  ] loop
    if to_regclass('public.' || t) is not null then
      execute format('revoke all on public.%I from anon', t);
    end if;
  end loop;
end $$;

-- Tell the website's API about the change straight away.
notify pgrst, 'reload schema';
