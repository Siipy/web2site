-- Update 2: the Client Portal shows the client's name from the Clients tab,
-- with the project name underneath. Paste into Supabase > SQL Editor and press Run.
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
