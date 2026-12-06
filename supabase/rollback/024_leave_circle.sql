-- Way back from 024_leave_circle.sql. What was freed meanwhile stays free.
drop function if exists public.admin_member_leftovers(uuid, uuid);
drop trigger if exists circle_members_free on public.circle_members;
drop function if exists private.free_after_leaving();

create or replace function private.sees_pot(pot uuid, person uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select case
      when p.gift_id is not null then exists (
        select 1 from public.gifts g
        where g.id = p.gift_id and g.recipient_id <> person
          and exists (select 1 from public.circle_members m where m.circle_id = g.circle_id and m.person_id = person)
          and exists (select 1 from public.circle_members m where m.circle_id = g.circle_id and m.person_id = g.recipient_id))
      else exists (
        select 1 from public.reservations r
        join public.wishes w on w.id = r.wish_id
        where r.id = p.reservation_id and w.owner_id <> person
          and exists (
            select 1 from public.circle_members a
            join public.circle_members b on b.circle_id = a.circle_id
            where a.person_id = person and b.person_id = w.owner_id))
    end
    from public.pots p where p.id = pot
  ), false)
$$;
