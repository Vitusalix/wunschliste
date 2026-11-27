-- Fix: the circle_members policy read circle_members itself (infinite recursion).
-- A security definer helper looks up the caller's circles without going through RLS.
create function private.my_circles() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select m.circle_id from public.circle_members m where m.person_id = private.me()
$$;
revoke all on function private.my_circles() from public, anon;
grant execute on function private.my_circles() to authenticated;

drop policy circles_select on public.circles;
create policy circles_select on public.circles for select to authenticated
using (id in (select private.my_circles()));

drop policy circle_members_select on public.circle_members;
create policy circle_members_select on public.circle_members for select to authenticated
using (circle_id in (select private.my_circles()));
