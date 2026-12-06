-- One chat per list and circle. Whoever shares two circles with a list owner now has two separate chats about them,
-- and each one is read only by the members of its circle: the same rule as for gift ideas (private.sees_gift).
-- Still holds: the list owner never receives anything of a chat about themselves, not even a pulse.

-- ---------- the column ----------
alter table public.messages add column circle_id uuid references public.circles(id) on delete cascade;

-- Old messages go to the one circle author and owner share. Several, or none: stop and change nothing.
do $$
declare
  open int;
begin
  update public.messages m set circle_id = (
    select a.circle_id from public.circle_members a
    join public.circle_members b on b.circle_id = a.circle_id and b.person_id = m.list_owner_id
    where a.person_id = m.author_id
  )
  where (
    select count(*) from public.circle_members a
    join public.circle_members b on b.circle_id = a.circle_id and b.person_id = m.list_owner_id
    where a.person_id = m.author_id
  ) = 1;
  select count(*) into open from public.messages m where m.circle_id is null;
  if open > 0 then raise exception 'messages without a single circle: %', open; end if;
end;
$$;

alter table public.messages alter column circle_id set not null;
create index messages_circle_idx on public.messages (circle_id, list_owner_id, created_at);

-- ---------- which circle a new message goes to ----------
-- An app that does not send a circle yet gets the only one author and owner share; with several it has to ask.
-- Runs with the rights of the caller, so it only ever looks at circles the caller is in: the answers
-- ('pick circle', 'unknown circle') tell nobody anything they could not see anyway.
-- The policy below still checks everything afterwards.
create function private.message_circle() returns trigger
language plpgsql set search_path = '' as $$
declare
  found uuid[];
begin
  if new.author_id = new.list_owner_id then raise exception 'unknown circle'; end if;
  select array_agg(a.circle_id) into found
  from public.circle_members a
  join public.circle_members b on b.circle_id = a.circle_id and b.person_id = new.list_owner_id
  where a.person_id = new.author_id
    and (new.circle_id is null or a.circle_id = new.circle_id);
  if found is null then raise exception 'unknown circle'; end if;
  if cardinality(found) > 1 then raise exception 'pick circle'; end if;
  new.circle_id := found[1];
  return new;
end;
$$;
revoke all on function private.message_circle() from public, anon, authenticated;

create trigger messages_circle before insert on public.messages
for each row execute function private.message_circle();

-- ---------- who reads and writes ----------
-- A reply stays in its chat (same owner, same circle), a wish reference points to a wish of that list.
-- Security definer, because a policy on messages must not read messages itself (recursion).
drop policy messages_insert on public.messages;
drop policy messages_select on public.messages;
drop function private.message_refs_ok(uuid, uuid, uuid);

create function private.message_refs_ok(owner uuid, circle uuid, reply uuid, wish uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select (reply is null or exists (
            select 1 from public.messages r where r.id = reply and r.list_owner_id = owner and r.circle_id = circle))
     and (wish is null or exists (
            select 1 from public.wishes w where w.id = wish and w.owner_id = owner))
$$;
revoke all on function private.message_refs_ok(uuid, uuid, uuid, uuid) from public, anon;
grant execute on function private.message_refs_ok(uuid, uuid, uuid, uuid) to authenticated;

create policy messages_select on public.messages for select to authenticated
using (private.sees_gift(list_owner_id, circle_id));

create policy messages_insert on public.messages for insert to authenticated
with check (
  author_id = (select private.me())
  and private.sees_gift(list_owner_id, circle_id)
  and private.message_refs_ok(list_owner_id, circle_id, reply_to, wish_id)
);

-- A late translation, once, from the author, as long as they may still read this chat.
create or replace function public.message_set_tr(message uuid, tr jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.messages m set tr = message_set_tr.tr
  where m.id = message and m.tr is null and m.author_id = private.me() and private.sees_gift(m.list_owner_id, m.circle_id);
end;
$$;

-- ---------- pulses: only the members of that circle, never the owner ----------
-- Same way as private.pulse: rows another transaction is pulsing right now are skipped.
create function private.pulse_chats(owners uuid[], circles uuid[]) returns void
language sql set search_path = '' as $$
  with due as (
    select p.id from public.pulses p
    where p.person_id in (
      select m.person_id
      from unnest(owners, circles) c (owner_id, circle_id)
      join public.circle_members m on m.circle_id = c.circle_id and m.person_id <> c.owner_id
    )
    order by p.id
    for update skip locked
  )
  update public.pulses p set changed_at = clock_timestamp() from due where due.id = p.id
$$;

create or replace function private.pulse_messages() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  owners uuid[];
  circles uuid[];
begin
  if tg_op = 'DELETE' then
    select array_agg(r.list_owner_id), array_agg(r.circle_id) into owners, circles from old_rows r;
  else
    select array_agg(r.list_owner_id), array_agg(r.circle_id) into owners, circles from new_rows r;
  end if;
  if owners is not null then
    perform private.pulse_chats(owners, circles);
  end if;
  return null;
end;
$$;

revoke all on function private.pulse_chats(uuid[], uuid[]), private.pulse_messages() from public, anon, authenticated;
