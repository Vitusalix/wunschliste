-- 029: own prices and budgets for the shopping list (027). Whoever gets a present notes what it costs them, and may set
-- a budget: one in total and one per gifted person. Like "bought" (027) only that person ever sees any of it: not the
-- other givers, never the gifted person. Own tables, read only by their own person, not in realtime; a change pulses
-- only the person's own devices. The wish or idea itself stays as it is. A price goes by itself when the reservation is
-- released or the idea gets another buyer (or none); it stays when the present is handed over.
-- Amounts in cents, 0 to 10 000 000 (100 000 euros). No amount (null) removes the row.

create table public.my_prices (
  id uuid primary key default gen_random_uuid(),
  person_id uuid not null references public.persons(id) on delete cascade,
  reservation_id uuid unique references public.reservations(id) on delete cascade,
  gift_id uuid unique references public.gifts(id) on delete cascade,
  cents integer not null check (cents between 0 and 10000000),
  updated_at timestamptz not null default now(),
  check (num_nonnulls(reservation_id, gift_id) = 1)
);
create index my_prices_person_idx on public.my_prices (person_id);

-- recipient_id null: the budget in total; otherwise the budget for that person.
create table public.my_budget (
  id uuid primary key default gen_random_uuid(),
  person_id uuid not null references public.persons(id) on delete cascade,
  recipient_id uuid references public.persons(id) on delete cascade,
  cents integer not null check (cents between 0 and 10000000),
  updated_at timestamptz not null default now(),
  check (recipient_id is distinct from person_id),
  unique nulls not distinct (person_id, recipient_id)
);
create index my_budget_recipient_idx on public.my_budget (recipient_id);

alter table public.my_prices enable row level security;
alter table public.my_budget enable row level security;
revoke all on public.my_prices, public.my_budget from public, anon, authenticated;
grant select on public.my_prices, public.my_budget to authenticated;
create policy my_prices_select on public.my_prices for select to authenticated
using (person_id = (select private.me()));
create policy my_budget_select on public.my_budget for select to authenticated
using (person_id = (select private.me()));

-- Note (or change, or remove) my price for one reservation or one idea of mine. Exactly one of reservation and gift.
create function public.set_my_price(reservation uuid default null, gift uuid default null, cents integer default null)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.me();
begin
  if num_nonnulls(reservation, gift) <> 1 then raise exception 'reservation or gift'; end if;
  if cents not between 0 and 10000000 then raise exception 'bad amount'; end if;
  if reservation is not null then
    -- the lock keeps the reservation from being released meanwhile
    perform 1 from public.reservations r join public.wishes w on w.id = r.wish_id
    where r.id = reservation and r.reserved_by = me and private.is_giver_of(w.owner_id) for update of r;
    if not found then raise exception 'not your reservation'; end if;
    if cents is null then
      delete from public.my_prices p where p.reservation_id = reservation;
    else
      insert into public.my_prices as p (person_id, reservation_id, cents) values (me, reservation, set_my_price.cents)
      on conflict (reservation_id) do update set cents = excluded.cents, updated_at = now();
    end if;
  else
    -- the lock keeps the buyer from giving the idea back meanwhile
    perform 1 from public.gifts g
    where g.id = gift and g.buyer_id = me and private.sees_gift(g.recipient_id, g.circle_id) for update;
    if not found then raise exception 'not yours'; end if;
    if cents is null then
      delete from public.my_prices p where p.gift_id = gift;
    else
      insert into public.my_prices as p (person_id, gift_id, cents) values (me, gift, set_my_price.cents)
      on conflict (gift_id) do update set cents = excluded.cents, updated_at = now();
    end if;
  end if;
  -- only my own devices: nobody else may notice anything
  perform private.pulse(array[]::uuid[], me);
end;
$$;

-- My budget in total (no recipient) or for one person I share a circle with. No amount removes it.
create function public.set_my_budget(cents integer default null, recipient uuid default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.me();
begin
  if me is null then raise exception 'unknown person'; end if;
  if cents not between 0 and 10000000 then raise exception 'bad amount'; end if;
  if recipient is not null and (recipient = me or not private.shares_circle(recipient)) then
    raise exception 'unknown person';
  end if;
  if cents is null then
    delete from public.my_budget b where b.person_id = me and b.recipient_id is not distinct from recipient;
  else
    insert into public.my_budget as b (person_id, recipient_id, cents) values (me, recipient, set_my_budget.cents)
    on conflict (person_id, recipient_id) do update set cents = excluded.cents, updated_at = now();
  end if;
  perform private.pulse(array[]::uuid[], me);
end;
$$;

-- A new buyer of an idea, or none, starts over: the old price goes (also when the buyer is removed: on delete set null).
create function private.drop_my_price_of_gift() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.my_prices p where p.gift_id = new.id;
  return null;
end;
$$;

create trigger gifts_drop_my_price after update of buyer_id on public.gifts
for each row when (old.buyer_id is distinct from new.buyer_id) execute function private.drop_my_price_of_gift();

revoke all on function private.drop_my_price_of_gift() from public, anon, authenticated;
revoke all on function public.set_my_price(uuid, uuid, integer), public.set_my_budget(integer, uuid)
  from public, anon, authenticated;
grant execute on function public.set_my_price(uuid, uuid, integer), public.set_my_budget(integer, uuid) to authenticated;
