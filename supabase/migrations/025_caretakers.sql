-- 025: a child without a device of its own, and the people who look after its list (Vitus, 06.12.2026).
-- The child is a normal person without a device. Only an admin decides who cares for it (admin_set_caretaker).
-- A caretaker shares a circle with the child and keeps the child's list like their own: add, change, sort and
-- delete wishes (pictures and "this or that" groups included) and set its profile photo. Caretakers are givers of
-- the child anyway, so they see reservations and chat as before; the child sees nothing of that, as every owner.
-- Every right is checked live: once caretaker and child no longer share a circle, the right is gone (see 024),
-- and comes back if they share one again. If the child later gets a device of its own, the caretakers stay.
-- An admin may also set the photo of somebody without a device of their own (Vitus: "Betreuer oder admin").

create table public.caretakers (
  child_id uuid not null references public.persons(id) on delete cascade,
  person_id uuid not null references public.persons(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (child_id, person_id),
  check (child_id <> person_id)
);
create index caretakers_person_idx on public.caretakers (person_id);

alter table public.caretakers enable row level security;
revoke all on public.caretakers from public, anon, authenticated;
grant select on public.caretakers to authenticated;

-- True if the current person cares for `child` right now: the row is there and they still share a circle.
create function private.cares_for(child uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(child <> private.me(), false)
    and exists (select 1 from public.caretakers c where c.child_id = child and c.person_id = private.me())
    and private.shares_circle(child)
$$;

-- The same for a storage folder name (anything that is not a person id is false).
create function private.cares_for_text(folder text) returns boolean
language sql stable security definer set search_path = '' as $$
  select case
    when folder ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      then private.cares_for(folder::uuid)
    else false
  end
$$;

-- Who may set the profile photo of `person`: the person, a caretaker, or an admin in a shared circle when the
-- person has no device of their own.
create function private.may_set_photo(person uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(person = private.me(), false)
    or private.cares_for(person)
    or (private.is_admin() and private.shares_circle(person)
        and not exists (select 1 from public.devices d where d.person_id = person))
$$;

create function private.may_set_photo_text(folder text) returns boolean
language sql stable security definer set search_path = '' as $$
  select case
    when folder ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      then private.may_set_photo(folder::uuid)
    else false
  end
$$;

revoke all on function private.cares_for(uuid), private.cares_for_text(text), private.may_set_photo(uuid),
  private.may_set_photo_text(text) from public, anon;
grant execute on function private.cares_for(uuid), private.cares_for_text(text), private.may_set_photo(uuid),
  private.may_set_photo_text(text) to authenticated;

-- A row is seen by whoever sees both people (or is one of them), like the people themselves.
create policy caretakers_select on public.caretakers for select to authenticated
using (
  (child_id = (select private.me()) or private.shares_circle(child_id))
  and (person_id = (select private.me()) or private.shares_circle(person_id))
);

-- Only an admin, only for a child they share a circle with, never for an admin or somebody with a device.
-- The caretaker must share a circle with the child. Taking a caretaker away always works.
create function public.admin_set_caretaker(child uuid, person uuid, cares boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_managed(child);
  if cares then
    if exists (select 1 from public.persons p where p.id = child and p.is_admin) then
      raise exception 'cannot care for admins';
    end if;
    if exists (select 1 from public.devices d where d.person_id = child) then
      raise exception 'has own device';
    end if;
    if person is null or person = child
      or not (person = private.me() or private.shares_circle(person))
      or not exists (
        select 1 from public.circle_members a
        join public.circle_members b on b.circle_id = a.circle_id
        where a.person_id = child and b.person_id = person) then
      raise exception 'unknown caretaker';
    end if;
    insert into public.caretakers (child_id, person_id) values (child, person) on conflict do nothing;
  else
    delete from public.caretakers c where c.child_id = child and c.person_id = person;
  end if;
  perform private.pulse(array[child], null);
end;
$$;
revoke all on function public.admin_set_caretaker(uuid, uuid, boolean) from public, anon, authenticated;
grant execute on function public.admin_set_caretaker(uuid, uuid, boolean) to authenticated;

-- Wishes: the owner or a caretaker writes the open wishes of the list. Reading stays as it is (002): a caretaker
-- is a giver of the child and sees what givers see.
alter policy wishes_insert on public.wishes
with check ((owner_id = (select private.me()) or private.cares_for(owner_id)) and deleted_at is null and gifted_at is null);

alter policy wishes_update on public.wishes
using ((owner_id = (select private.me()) or private.cares_for(owner_id)) and deleted_at is null and gifted_at is null)
with check (owner_id = (select private.me()) or private.cares_for(owner_id));

-- Deleting as before (003), for the owner or a caretaker.
create or replace function public.delete_wish(wish uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.me();
begin
  if not exists (
    select 1 from public.wishes w
    where w.id = wish and (w.owner_id = me or private.cares_for(w.owner_id))
      and w.deleted_at is null and w.gifted_at is null
  ) then
    raise exception 'wish not found';
  end if;
  if exists (select 1 from public.reservations r where r.wish_id = wish) then
    update public.wishes set deleted_at = now() where id = wish;
  else
    delete from public.wishes where id = wish;
  end if;
end;
$$;

-- Sorting as before (012); with `child`, the list of that child, for a caretaker only.
drop function public.reorder_wishes(uuid[]);
create function public.reorder_wishes(ids uuid[], child uuid default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.me();
  who uuid := coalesce(child, private.me());
begin
  if me is null or not (who = me or private.cares_for(who)) then
    raise exception 'unknown person';
  end if;
  perform 1 from private.places where person_id = who for update;
  update public.wishes w set position = n.place
  from (
    select o.id, row_number() over (order by i.nr nulls last, o.position, o.created_at, o.id) as place
    from public.wishes o
    left join (
      select x.id, min(x.nr) as nr from unnest(ids) with ordinality x(id, nr) group by x.id
    ) i on i.id = o.id
    where o.owner_id = who and o.deleted_at is null and o.gifted_at is null
  ) n
  where n.id = w.id and w.position <> n.place;
end;
$$;
revoke all on function public.reorder_wishes(uuid[], uuid) from public, anon, authenticated;
grant execute on function public.reorder_wishes(uuid[], uuid) to authenticated;

-- Profile photo as before (019); with `child`, the photo of that person (see private.may_set_photo).
drop function public.set_my_photo(text);
create function public.set_my_photo(path text, child uuid default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.me();
  who uuid := coalesce(child, private.me());
begin
  if me is null or not private.may_set_photo(who) then raise exception 'not allowed' using errcode = '42501'; end if;
  if path is not null and not (
    path like who::text || '/%'
    and path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.jpg$'
    and exists (select 1 from storage.objects o where o.bucket_id = 'person-photos' and o.name = path)
  ) then
    raise exception 'photo not found' using errcode = 'P0002';
  end if;
  update public.persons p set photo_path = path where p.id = who;
  perform private.pulse(array[who], who);
end;
$$;
revoke all on function public.set_my_photo(text, uuid) from public, anon, authenticated;
grant execute on function public.set_my_photo(text, uuid) to authenticated;

-- Pictures: wish pictures of a child lie in the child's folder, so every giver of the child can read them.
drop policy wish_images_insert on storage.objects;
create policy wish_images_insert on storage.objects for insert to authenticated
with check (
  bucket_id = 'wish-images'
  and ((storage.foldername(name))[1] = (select private.me())::text or private.cares_for_text((storage.foldername(name))[1]))
);

drop policy wish_images_delete on storage.objects;
create policy wish_images_delete on storage.objects for delete to authenticated
using (
  bucket_id = 'wish-images'
  and ((storage.foldername(name))[1] = (select private.me())::text or private.cares_for_text((storage.foldername(name))[1]))
);

drop policy person_photos_insert on storage.objects;
create policy person_photos_insert on storage.objects for insert to authenticated
with check (bucket_id = 'person-photos' and private.may_set_photo_text((storage.foldername(name))[1]));

drop policy person_photos_delete on storage.objects;
create policy person_photos_delete on storage.objects for delete to authenticated
using (bucket_id = 'person-photos' and private.may_set_photo_text((storage.foldername(name))[1]));

-- Pulses as before (010). New: when a caretaker changes what the child could see, the child gets a pulse too,
-- the same one it would get for doing it itself (only matters once the child has a device).
create or replace function private.pulse_wishes() returns trigger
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
    perform private.pulse('{}', s.child)
    from (select distinct x as child from unnest(shown) x) s
    where s.child <> me and private.cares_for(s.child);
  end if;
  return null;
end;
$$;
revoke all on function private.pulse_wishes() from public, anon, authenticated;
