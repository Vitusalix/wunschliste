-- 027: "bought" for the shopping list. Whoever gets a present (the one who reserved a wish, the buyer of an idea)
-- may tick it off as bought. Only they ever see that tick: not the other givers, never the gifted person.
-- That is why it lives in its own table, read only by its own person, and not as a column of reservations or gifts
-- (other givers read those rows). The table is not in realtime; a change pulses only the person's own devices.
-- The tick goes by itself when the reservation is released or the idea gets another buyer (or none).

create table public.bought (
  id uuid primary key default gen_random_uuid(),
  person_id uuid not null references public.persons(id) on delete cascade,
  reservation_id uuid unique references public.reservations(id) on delete cascade,
  gift_id uuid unique references public.gifts(id) on delete cascade,
  bought_at timestamptz not null default now(),
  check (num_nonnulls(reservation_id, gift_id) = 1)
);
create index bought_person_idx on public.bought (person_id);

alter table public.bought enable row level security;
revoke all on public.bought from public, anon, authenticated;
grant select on public.bought to authenticated;
create policy bought_select on public.bought for select to authenticated
using (person_id = (select private.me()));

-- Tick (or untick) one reservation or one idea of mine. Exactly one of reservation and gift.
create function public.set_bought(reservation uuid default null, gift uuid default null, bought boolean default null)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.me();
begin
  if num_nonnulls(reservation, gift) <> 1 or bought is null then raise exception 'reservation or gift'; end if;
  if reservation is not null then
    -- the lock keeps the reservation from being released meanwhile
    perform 1 from public.reservations r join public.wishes w on w.id = r.wish_id
    where r.id = reservation and r.reserved_by = me and private.is_giver_of(w.owner_id) for update of r;
    if not found then raise exception 'not your reservation'; end if;
  else
    -- the lock keeps the buyer from giving the idea back meanwhile
    perform 1 from public.gifts g
    where g.id = gift and g.buyer_id = me and private.sees_gift(g.recipient_id, g.circle_id) for update;
    if not found then raise exception 'not yours'; end if;
  end if;
  if bought then
    insert into public.bought (person_id, reservation_id, gift_id) values (me, reservation, gift) on conflict do nothing;
  else
    delete from public.bought b where b.reservation_id = reservation or b.gift_id = gift;
  end if;
  -- only my own devices: nobody else may notice anything
  perform private.pulse(array[]::uuid[], me);
end;
$$;

-- A new buyer of an idea, or none, starts over: the old tick goes (also when the buyer is removed: on delete set null).
create function private.drop_bought_of_gift() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.bought b where b.gift_id = new.id;
  return null;
end;
$$;

create trigger gifts_drop_bought after update of buyer_id on public.gifts
for each row when (old.buyer_id is distinct from new.buyer_id) execute function private.drop_bought_of_gift();

revoke all on function private.drop_bought_of_gift() from public, anon, authenticated;
revoke all on function public.set_bought(uuid, uuid, boolean) from public, anon, authenticated;
grant execute on function public.set_bought(uuid, uuid, boolean) to authenticated;
