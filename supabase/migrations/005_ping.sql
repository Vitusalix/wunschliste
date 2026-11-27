-- Tiny public health check, called every few days by .github/workflows/keep-alive.yml
-- so the free Supabase project does not fall asleep in quiet months. Returns no data.
create function public.ping() returns text
language sql stable set search_path = '' as $$
  select 'ok'::text
$$;

revoke all on function public.ping() from public;
grant execute on function public.ping() to anon, authenticated;
