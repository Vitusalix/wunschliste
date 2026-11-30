-- Live updates without a leak. Realtime does not apply row level security to DELETE events, so deleting a
-- wish told everyone (also its owner) whether the row really went away. Instead of the tables themselves, each
-- person now follows one row of their own that only says "something you may see has changed".
-- A list owner gets a pulse only for what they do to their own list: exactly one, reserved or not.

-- The key is a random number, because DELETE events carry the key to everyone.
create table public.pulses (
  id uuid primary key default gen_random_uuid(),
  person_id uuid not null unique references public.persons(id) on delete cascade,
  changed_at timestamptz not null default now()
);

alter table public.pulses enable row level security;
revoke all on public.pulses from anon, authenticated;
grant select on public.pulses to authenticated;
create policy pulses_select on public.pulses for select to authenticated
using (person_id = (select private.me()));

create function private.add_pulse() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.pulses (person_id) values (new.id) on conflict (person_id) do nothing;
  return null;
end;
$$;

create trigger persons_pulse after insert on public.persons
for each row execute function private.add_pulse();

insert into public.pulses (person_id) select p.id from public.persons p on conflict (person_id) do nothing;

-- Pulse for the givers of these lists (same rule as private.is_giver_of) and for one more person, if given.
-- Rows another transaction is pulsing right now are skipped: their person gets that pulse anyway, and a hint
-- must never make anyone wait or fail. The app also reloads once a minute.
-- No owner rights of its own: it only works when called by the trigger functions below.
create function private.pulse(owners uuid[], also uuid) returns void
language sql set search_path = '' as $$
  with due as (
    select p.id from public.pulses p
    where p.person_id = also
       or p.person_id in (
         select giver.person_id
         from public.circle_members listed
         join public.circle_members giver on giver.circle_id = listed.circle_id
         where listed.person_id = any (owners) and giver.person_id <> listed.person_id
       )
    order by p.id
    for update skip locked
  )
  update public.pulses p set changed_at = clock_timestamp() from due where due.id = p.id
$$;

-- Wishes: the owner only if they did it themselves and could see the wish before or after. A hidden wish can
-- vanish through something its owner does elsewhere (an admin removing a person); that must stay silent.
create function private.pulse_wishes() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.me();
  owners uuid[];
  shown uuid[];
begin
  if tg_op = 'INSERT' then
    select array_agg(r.owner_id), array_agg(r.owner_id) filter (where r.deleted_at is null and r.gifted_at is null)
    into owners, shown from new_rows r;
  elsif tg_op = 'DELETE' then
    select array_agg(r.owner_id), array_agg(r.owner_id) filter (where r.deleted_at is null and r.gifted_at is null)
    into owners, shown from old_rows r;
  else
    select array_agg(r.owner_id), array_agg(r.owner_id) filter (where r.deleted_at is null and r.gifted_at is null)
    into owners, shown from (select * from old_rows union all select * from new_rows) r;
  end if;
  if owners is not null then
    perform private.pulse(owners, case when me = any (shown) then me end);
  end if;
  return null;
end;
$$;

-- Reservations and chat: never the owner of the list.
create function private.pulse_reservations() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  owners uuid[];
begin
  if tg_op = 'INSERT' then
    select array_agg(w.owner_id) into owners from new_rows r join public.wishes w on w.id = r.wish_id;
  else
    select array_agg(w.owner_id) into owners from old_rows r join public.wishes w on w.id = r.wish_id;
  end if;
  if owners is not null then
    perform private.pulse(owners, null);
  end if;
  return null;
end;
$$;

-- Messages are never edited. They only lose a reference when a wish or message goes, which is a pulse already.
create function private.pulse_messages() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  owners uuid[];
begin
  if tg_op = 'DELETE' then
    select array_agg(r.list_owner_id) into owners from old_rows r;
  else
    select array_agg(r.list_owner_id) into owners from new_rows r;
  end if;
  if owners is not null then
    perform private.pulse(owners, null);
  end if;
  return null;
end;
$$;

-- Once per statement, so a long import is one pulse and not fifty.
create trigger wishes_pulse_insert after insert on public.wishes
referencing new table as new_rows for each statement execute function private.pulse_wishes();
create trigger wishes_pulse_update after update on public.wishes
referencing old table as old_rows new table as new_rows for each statement execute function private.pulse_wishes();
create trigger wishes_pulse_delete after delete on public.wishes
referencing old table as old_rows for each statement execute function private.pulse_wishes();

create trigger reservations_pulse_insert after insert on public.reservations
referencing new table as new_rows for each statement execute function private.pulse_reservations();
create trigger reservations_pulse_delete after delete on public.reservations
referencing old table as old_rows for each statement execute function private.pulse_reservations();

create trigger messages_pulse_insert after insert on public.messages
referencing new table as new_rows for each statement execute function private.pulse_messages();
create trigger messages_pulse_delete after delete on public.messages
referencing old table as old_rows for each statement execute function private.pulse_messages();

-- Only the triggers use these, no app user calls them.
revoke all on function private.add_pulse(), private.pulse(uuid[], uuid), private.pulse_wishes(),
  private.pulse_reservations(), private.pulse_messages() from public, anon, authenticated;

alter publication supabase_realtime add table public.pulses;

-- A wish number can no longer be chosen. With a free choice, adding a deleted wish again under its old number
-- told the owner by "already exists" that it had been reserved.
revoke insert on public.wishes from authenticated;
grant insert (owner_id, title, url, price, note, image_path, image_paths, favorite) on public.wishes to authenticated;
