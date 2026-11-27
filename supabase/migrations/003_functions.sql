-- Functions the app calls via RPC. All run as owner but check the caller themselves.

create extension if not exists pgcrypto with schema extensions;

create function private.normalize_code(code text) returns text
language sql immutable set search_path = '' as $$
  select upper(regexp_replace(coalesce(code, ''), '[^A-Za-z0-9]', '', 'g'))
$$;

create function private.hash_code(code text) returns text
language sql immutable set search_path = '' as $$
  select encode(extensions.digest(private.normalize_code(code), 'sha256'), 'hex')
$$;

-- 12 characters from a 32-letter alphabet without look-alikes (60 bits), e.g. "K7QM-2XTR-9HBW".
create function private.new_code() returns text
language plpgsql volatile set search_path = '' as $$
declare
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  bytes bytea := extensions.gen_random_bytes(12);
  result text := '';
begin
  for i in 0..11 loop
    result := result || substr(alphabet, (get_byte(bytes, i) % 32) + 1, 1);
    if i in (3, 7) then result := result || '-'; end if;
  end loop;
  return result;
end;
$$;

-- First start only: the very first caller becomes admin of a new circle.
create function public.bootstrap(admin_name text, circle_name text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  new_circle uuid;
  new_person uuid;
begin
  if uid is null then raise exception 'not signed in'; end if;
  perform pg_advisory_xact_lock(424242);
  if exists (select 1 from public.persons) then raise exception 'already set up'; end if;
  insert into public.circles (name) values (circle_name) returning id into new_circle;
  insert into public.persons (display_name, is_admin) values (admin_name, true) returning id into new_person;
  insert into public.circle_members (circle_id, person_id) values (new_circle, new_person);
  insert into public.devices (user_id, person_id) values (uid, new_person)
  on conflict (user_id) do update set person_id = excluded.person_id, invite_id = null;
  return new_person;
end;
$$;

create function public.claim_invite(code text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  inv record;
begin
  if uid is null then raise exception 'not signed in'; end if;
  select i.id, i.person_id into inv
  from public.invites i
  where i.code_hash = private.hash_code(code) and i.revoked_at is null;
  if not found then raise exception 'invalid code' using errcode = 'P0002'; end if;
  insert into public.devices (user_id, person_id, invite_id) values (uid, inv.person_id, inv.id)
  on conflict (user_id) do update
    set person_id = excluded.person_id, invite_id = excluded.invite_id, created_at = now();
  return inv.person_id;
end;
$$;

-- Owner deletes a wish. If it was reserved it is only hidden from the owner, so the giver gets told.
create function public.delete_wish(wish uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.me();
begin
  if not exists (
    select 1 from public.wishes w
    where w.id = wish and w.owner_id = me and w.deleted_at is null and w.gifted_at is null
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

-- The reserver marks a wish as handed over (or takes that back).
create function public.set_gifted(wish uuid, gifted boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (
    select 1 from public.reservations r where r.wish_id = wish and r.reserved_by = private.me()
  ) then
    raise exception 'not your reservation';
  end if;
  update public.wishes set gifted_at = case when gifted then now() else null end where id = wish;
end;
$$;

-- When a reservation of a wish the owner already deleted is released, remove the wish for good.
create function private.cleanup_deleted_wish() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.wishes where id = old.wish_id and deleted_at is not null;
  return old;
end;
$$;

create trigger reservations_cleanup after delete on public.reservations
for each row execute function private.cleanup_deleted_wish();

-- ---------- Admin ----------

create function private.require_admin() returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'admin only'; end if;
end;
$$;

-- Admin may only manage people they share a circle with (or themselves).
create function private.require_managed(person uuid) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_admin();
  if not (person = private.me() or private.shares_circle(person)) then
    raise exception 'unknown person';
  end if;
end;
$$;

create function public.admin_people()
returns table (id uuid, display_name text, is_admin boolean, devices integer, has_link boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_admin();
  return query
    select p.id, p.display_name, p.is_admin,
      (select count(*) from public.devices d where d.person_id = p.id)::integer,
      exists (select 1 from public.invites i where i.person_id = p.id and i.revoked_at is null)
    from public.persons p
    where p.id = private.me() or private.shares_circle(p.id)
    order by p.created_at;
end;
$$;

create function public.admin_create_person(name text, circle uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  new_person uuid;
begin
  perform private.require_admin();
  if not exists (
    select 1 from public.circle_members m where m.circle_id = circle and m.person_id = private.me()
  ) then
    raise exception 'unknown circle';
  end if;
  insert into public.persons (display_name) values (trim(name)) returning id into new_person;
  insert into public.circle_members (circle_id, person_id) values (circle, new_person);
  return new_person;
end;
$$;

create function public.admin_rename_person(person uuid, name text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_managed(person);
  update public.persons set display_name = trim(name) where id = person;
end;
$$;

-- New personal link. Old links of that person stop working and their devices are signed out.
create function public.admin_new_invite(person uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare
  code text := private.new_code();
begin
  perform private.require_managed(person);
  update public.invites set revoked_at = now() where person_id = person and revoked_at is null;
  delete from public.devices d
  where d.person_id = person
    and d.invite_id in (select i.id from public.invites i where i.person_id = person and i.revoked_at is not null);
  insert into public.invites (person_id, code_hash) values (person, private.hash_code(code));
  return code;
end;
$$;

create function public.admin_remove_person(person uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_managed(person);
  if person = private.me() then raise exception 'cannot remove yourself'; end if;
  delete from public.persons where id = person;
end;
$$;

create function public.admin_create_circle(name text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  new_circle uuid;
begin
  perform private.require_admin();
  insert into public.circles (name) values (trim(name)) returning id into new_circle;
  insert into public.circle_members (circle_id, person_id) values (new_circle, private.me());
  return new_circle;
end;
$$;

create function public.admin_set_member(person uuid, circle uuid, member boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_managed(person);
  if not exists (
    select 1 from public.circle_members m where m.circle_id = circle and m.person_id = private.me()
  ) then
    raise exception 'unknown circle';
  end if;
  if member then
    insert into public.circle_members (circle_id, person_id) values (circle, person) on conflict do nothing;
  else
    delete from public.circle_members where circle_id = circle and person_id = person;
  end if;
end;
$$;

-- Privileges: only signed-in users may call the public functions; helpers stay internal.
revoke all on all functions in schema public from public, anon, authenticated;
revoke all on all functions in schema private from public, anon;
grant execute on all functions in schema private to authenticated;
grant execute on function
  public.bootstrap(text, text),
  public.claim_invite(text),
  public.delete_wish(uuid),
  public.set_gifted(uuid, boolean),
  public.admin_people(),
  public.admin_create_person(text, uuid),
  public.admin_rename_person(uuid, text),
  public.admin_new_invite(uuid),
  public.admin_remove_person(uuid),
  public.admin_create_circle(text),
  public.admin_set_member(uuid, uuid, boolean)
to authenticated;
