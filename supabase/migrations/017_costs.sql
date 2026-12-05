-- 017: sharing costs. Whoever gets a present (the buyer of an idea, the one who reserved a wish) pays first and notes
-- the total in a "pot". Others say "I'm in" (or the payer adds them, e.g. a grandmother without the app), and each
-- line can be ticked off as paid by either side. How much each one pays is worked out by the app (js/split.js):
-- fixed amounts first, the rest in equal parts.
-- The gifted person must never learn of a pot: same rules as 016. Nobody reads or writes the tables directly, and
-- whatever a caller may not see answers exactly like an id that does not exist.
-- The payer is not stored: it is always gifts.buyer_id or reservations.reserved_by. When that changes the pot goes.

create table public.pots (
  id uuid primary key default gen_random_uuid(),
  gift_id uuid unique references public.gifts(id) on delete cascade,
  reservation_id uuid unique references public.reservations(id) on delete cascade,
  total_cents integer not null check (total_cents between 0 and 10000000),
  currency text not null default 'EUR' check (currency = 'EUR'),
  payer_in boolean not null default true, -- the payer carries a share too (off: only lays out, e.g. for the children)
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (num_nonnulls(gift_id, reservation_id) = 1)
);

create table public.shares (
  pot_id uuid not null references public.pots(id) on delete cascade,
  person_id uuid not null references public.persons(id) on delete cascade,
  cents integer check (cents is null or cents between 0 and 10000000), -- null: an equal part of the rest
  settled_at timestamptz,
  settled_by uuid references public.persons(id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (pot_id, person_id)
);
create index shares_person_idx on public.shares (person_id);

create trigger pots_touch before update on public.pots
for each row execute function public.touch_updated_at();

alter table public.pots enable row level security;
alter table public.shares enable row level security;
revoke all on public.pots, public.shares from public, anon, authenticated;

-- May this person see the pot: everyone of the circle of the idea, or everyone giving to the owner of the wish,
-- but never the gifted person.
create function private.sees_pot(pot uuid, person uuid) returns boolean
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

-- Who lays out the money for the pot.
create function private.pot_payer(pot uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select g.buyer_id from public.pots p join public.gifts g on g.id = p.gift_id where p.id = pot),
    (select r.reserved_by from public.pots p join public.reservations r on r.id = p.reservation_id where p.id = pot))
$$;

create function private.pot_unknown() returns void
language plpgsql set search_path = '' as $$
begin
  raise exception 'pot not found' using errcode = 'P0002';
end;
$$;

-- Fixed amounts may not add up to more than the total.
create function private.pot_fits(pot uuid) returns void
language plpgsql set search_path = '' as $$
begin
  if (select coalesce(sum(s.cents), 0) from public.shares s where s.pot_id = pot)
     > (select p.total_cents from public.pots p where p.id = pot) then
    raise exception 'fixed amounts exceed the total' using errcode = 'P0001';
  end if;
end;
$$;

-- Pots I may see, with their shares. Never one for a present for me.
create function public.pot_list()
returns table (id uuid, gift_id uuid, wish_id uuid, payer_id uuid, total_cents integer, currency text, payer_in boolean,
  updated_at timestamptz, shares jsonb)
language sql stable security definer set search_path = '' as $$
  select p.id, p.gift_id, r.wish_id, private.pot_payer(p.id), p.total_cents, p.currency, p.payer_in, p.updated_at,
    coalesce((select jsonb_agg(jsonb_build_object('person_id', s.person_id, 'cents', s.cents, 'settled_at', s.settled_at,
      'settled_by', s.settled_by) order by s.created_at, s.person_id) from public.shares s where s.pot_id = p.id), '[]'::jsonb)
  from public.pots p
  left join public.reservations r on r.id = p.reservation_id
  where private.sees_pot(p.id, private.me())
  order by p.created_at, p.id
$$;

-- The payer notes or changes the total. Exactly one of gift and wish.
create function public.pot_set(gift uuid, wish uuid, total_cents integer, payer_in boolean default true) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.me();
  res uuid;
  made uuid;
begin
  if num_nonnulls(gift, wish) <> 1 then perform private.pot_unknown(); end if;
  if gift is not null then
    -- the lock keeps the buyer from giving the idea back meanwhile
    perform 1 from public.gifts g
    where g.id = gift and g.buyer_id = me and private.sees_gift(g.recipient_id, g.circle_id) for update;
    if not found then perform private.pot_unknown(); end if;
    insert into public.pots as p (gift_id, total_cents, payer_in) values (gift, pot_set.total_cents, coalesce(pot_set.payer_in, true))
    on conflict (gift_id) do update set total_cents = excluded.total_cents, payer_in = excluded.payer_in
    returning p.id into made;
  else
    select r.id into res from public.reservations r join public.wishes w on w.id = r.wish_id
    where r.wish_id = wish and r.reserved_by = me and private.is_giver_of(w.owner_id) for update of r;
    if not found then perform private.pot_unknown(); end if;
    insert into public.pots as p (reservation_id, total_cents, payer_in) values (res, pot_set.total_cents, coalesce(pot_set.payer_in, true))
    on conflict (reservation_id) do update set total_cents = excluded.total_cents, payer_in = excluded.payer_in
    returning p.id into made;
  end if;
  perform private.pot_fits(made);
  return made;
end;
$$;

create function public.pot_delete(pot uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.pots p
  where p.id = pot and private.sees_pot(p.id, private.me()) and private.pot_payer(p.id) = private.me();
  if not found then perform private.pot_unknown(); end if;
end;
$$;

-- "I'm in" (or out) for oneself; the payer may also add or remove others who see the pot.
create function public.share_join(pot uuid, person uuid, take_part boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.me();
  payer uuid;
begin
  perform 1 from public.pots p where p.id = pot and private.sees_pot(p.id, me) for update;
  if not found then perform private.pot_unknown(); end if;
  payer := private.pot_payer(pot);
  if person is null or (person <> me and payer is distinct from me) or person = payer
     or not private.sees_pot(pot, person) then
    perform private.pot_unknown();
  end if;
  if take_part then
    insert into public.shares (pot_id, person_id) values (pot, person) on conflict do nothing;
  else
    delete from public.shares s where s.pot_id = pot and s.person_id = person;
  end if;
end;
$$;

-- The payer fixes what one person pays (null: an equal part again).
create function public.share_cents(pot uuid, person uuid, cents integer) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.pots p
  where p.id = pot and private.sees_pot(p.id, private.me()) and private.pot_payer(p.id) = private.me() for update;
  if not found then perform private.pot_unknown(); end if;
  update public.shares s set cents = share_cents.cents where s.pot_id = pot and s.person_id = person;
  if not found then perform private.pot_unknown(); end if;
  perform private.pot_fits(pot);
end;
$$;

-- Paid (or not yet): the payer or the person themselves.
create function public.share_settled(pot uuid, person uuid, settled boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.me();
begin
  update public.shares s
  set settled_at = case when settled then coalesce(s.settled_at, now()) end, settled_by = case when settled then me end
  where s.pot_id = pot and s.person_id = person and private.sees_pot(pot, me)
    and (person = me or private.pot_payer(pot) = me);
  if not found then perform private.pot_unknown(); end if;
end;
$$;

-- A new buyer, or none, means a new deal: the old pot goes. Also when the buyer is removed (on delete set null).
create function private.drop_pot_of_gift() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.pots p where p.gift_id = new.id;
  return null;
end;
$$;

create trigger gifts_drop_pot after update of buyer_id on public.gifts
for each row when (old.buyer_id is distinct from new.buyer_id) execute function private.drop_pot_of_gift();

-- Pulses: for an idea everyone of its circle but the gifted person, for a wish the givers of its owner.
-- When the idea or reservation itself is gone, its own pulse has told everyone already.
create function private.pulse_pots(gifts uuid[], reservations uuid[]) returns void
language plpgsql set search_path = '' as $$
declare
  circles uuid[];
  recipients uuid[];
  owners uuid[];
begin
  select array_agg(g.circle_id), array_agg(g.recipient_id) into circles, recipients
  from public.gifts g where g.id = any (gifts);
  if circles is not null then perform private.pulse_circles(circles, recipients); end if;
  select array_agg(w.owner_id) into owners
  from public.reservations r join public.wishes w on w.id = r.wish_id where r.id = any (reservations);
  if owners is not null then perform private.pulse(owners, null); end if;
end;
$$;

create function private.pulse_pot_rows() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  gifts uuid[];
  reservations uuid[];
begin
  if tg_op = 'INSERT' then
    select array_agg(r.gift_id), array_agg(r.reservation_id) into gifts, reservations from new_rows r;
  elsif tg_op = 'DELETE' then
    select array_agg(r.gift_id), array_agg(r.reservation_id) into gifts, reservations from old_rows r;
  else
    select array_agg(r.gift_id), array_agg(r.reservation_id) into gifts, reservations
    from (select * from old_rows union all select * from new_rows) r;
  end if;
  if gifts is not null then perform private.pulse_pots(gifts, reservations); end if;
  return null;
end;
$$;

create function private.pulse_share_rows() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  gifts uuid[];
  reservations uuid[];
begin
  if tg_op = 'INSERT' then
    select array_agg(p.gift_id), array_agg(p.reservation_id) into gifts, reservations
    from public.pots p where p.id in (select r.pot_id from new_rows r);
  elsif tg_op = 'DELETE' then
    select array_agg(p.gift_id), array_agg(p.reservation_id) into gifts, reservations
    from public.pots p where p.id in (select r.pot_id from old_rows r);
  else
    select array_agg(p.gift_id), array_agg(p.reservation_id) into gifts, reservations
    from public.pots p where p.id in (select r.pot_id from new_rows r);
  end if;
  if gifts is not null then perform private.pulse_pots(gifts, reservations); end if;
  return null;
end;
$$;

create trigger pots_pulse_insert after insert on public.pots
referencing new table as new_rows for each statement execute function private.pulse_pot_rows();
create trigger pots_pulse_update after update on public.pots
referencing old table as old_rows new table as new_rows for each statement execute function private.pulse_pot_rows();
create trigger pots_pulse_delete after delete on public.pots
referencing old table as old_rows for each statement execute function private.pulse_pot_rows();
create trigger shares_pulse_insert after insert on public.shares
referencing new table as new_rows for each statement execute function private.pulse_share_rows();
create trigger shares_pulse_update after update on public.shares
referencing old table as old_rows new table as new_rows for each statement execute function private.pulse_share_rows();
create trigger shares_pulse_delete after delete on public.shares
referencing old table as old_rows for each statement execute function private.pulse_share_rows();

-- Rights: only the six functions below, only for signed-in devices.
revoke all on function private.sees_pot(uuid, uuid), private.pot_payer(uuid), private.pot_unknown(), private.pot_fits(uuid),
  private.drop_pot_of_gift(), private.pulse_pots(uuid[], uuid[]), private.pulse_pot_rows(), private.pulse_share_rows()
  from public, anon, authenticated;
revoke all on function public.pot_list(), public.pot_set(uuid, uuid, integer, boolean), public.pot_delete(uuid),
  public.share_join(uuid, uuid, boolean), public.share_cents(uuid, uuid, integer), public.share_settled(uuid, uuid, boolean)
  from public, anon, authenticated;
grant execute on function public.pot_list(), public.pot_set(uuid, uuid, integer, boolean), public.pot_delete(uuid),
  public.share_join(uuid, uuid, boolean), public.share_cents(uuid, uuid, integer), public.share_settled(uuid, uuid, boolean)
  to authenticated;
