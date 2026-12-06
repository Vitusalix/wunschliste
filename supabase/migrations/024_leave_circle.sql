-- What happens when someone is taken out of a circle (admin_set_member, or the circle goes).
-- Whatever they can no longer see becomes free for the others: their reservations on lists they no longer share a
-- circle with (the pot of such a reservation goes with it), the ideas of that circle they were getting, and their
-- unpaid shares in pots they no longer see. Paid shares stay. Whoever still shares another circle with a list owner
-- keeps everything on that list.
-- A reservation pot is now seen only by those sharing a circle with the list owner AND with the one who reserved,
-- so nobody sees a pot of someone they do not know.
-- Admins can ask beforehand how much becomes free (admin_member_leftovers), counted only from what they see themselves.

-- ---------- who sees a pot ----------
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
            where a.person_id = person and b.person_id = w.owner_id)
          and exists (
            select 1 from public.circle_members a
            join public.circle_members b on b.circle_id = a.circle_id
            where a.person_id = person and b.person_id = r.reserved_by))
    end
    from public.pots p where p.id = pot
  ), false)
$$;

-- ---------- freeing what someone no longer sees ----------
-- Runs after the membership is gone. The pulses come from the triggers of the rows that change, as always:
-- never for the list owner or the gifted person.
create function private.free_after_leaving() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  x uuid := old.person_id;
begin
  -- reservations on lists x no longer sees (a pot of such a reservation goes with it)
  delete from public.reservations r
  using public.wishes w
  where w.id = r.wish_id and r.reserved_by = x
    and not exists (
      select 1 from public.circle_members a
      join public.circle_members b on b.circle_id = a.circle_id
      where a.person_id = x and b.person_id = w.owner_id);
  -- ideas of this circle x was getting (their pots go by the trigger on buyer_id)
  update public.gifts g set buyer_id = null
  where g.circle_id = old.circle_id and g.buyer_id = x
    and not exists (select 1 from public.circle_members m where m.circle_id = old.circle_id and m.person_id = x);
  -- x's unpaid shares in pots x no longer sees
  delete from public.shares s
  where s.person_id = x and s.settled_at is null and not private.sees_pot(s.pot_id, x);
  return null;
end;
$$;

create trigger circle_members_free after delete on public.circle_members
for each row execute function private.free_after_leaving();

-- ---------- asking first ----------
-- How much of what I see becomes free if this person leaves this circle (and only this one). It really takes them out,
-- counts and takes it all back, so the numbers are exactly what would happen. Only counts, never which ones.
create function public.admin_member_leftovers(person uuid, circle uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.me();
  res uuid[];
  ideas uuid[];
  pots uuid[];
  n_res int := 0;
  n_ideas int := 0;
  n_shares int := 0;
begin
  perform private.require_admin();
  if not exists (select 1 from public.circle_members m where m.circle_id = circle and m.person_id = me) then
    raise exception 'unknown circle';
  end if;
  if not exists (select 1 from public.circle_members m where m.circle_id = circle and m.person_id = person) then
    raise exception 'unknown person';
  end if;
  -- what I see of theirs now
  select array_agg(r.id) into res
  from public.reservations r join public.wishes w on w.id = r.wish_id
  where r.reserved_by = person and private.is_giver_of(w.owner_id);
  select array_agg(g.id) into ideas
  from public.gifts g where g.buyer_id = person and private.sees_gift(g.recipient_id, g.circle_id);
  select array_agg(s.pot_id) into pots
  from public.shares s where s.person_id = person and s.settled_at is null and private.sees_pot(s.pot_id, me);
  -- try it, count, take it back
  begin
    delete from public.circle_members m where m.circle_id = circle and m.person_id = person;
    select count(*) into n_res from unnest(res) x (id)
    where not exists (select 1 from public.reservations r where r.id = x.id);
    select count(*) into n_ideas from unnest(ideas) x (id)
    where not exists (select 1 from public.gifts g where g.id = x.id and g.buyer_id = person);
    select count(*) into n_shares from unnest(pots) x (id)
    where not exists (select 1 from public.shares s where s.pot_id = x.id and s.person_id = person);
    raise exception 'take it back' using errcode = 'WL024';
  exception when sqlstate 'WL024' then
    null;
  end;
  return jsonb_build_object('reservations', n_res, 'ideas', n_ideas, 'shares', n_shares);
end;
$$;

revoke all on function private.free_after_leaving() from public, anon, authenticated;
revoke all on function public.admin_member_leftovers(uuid, uuid) from public, anon, authenticated;
grant execute on function public.admin_member_leftovers(uuid, uuid) to authenticated;
