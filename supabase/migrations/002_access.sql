-- Access rules. Core promise: a person never receives reservations or chat messages of their own list.

create schema if not exists private;
grant usage on schema private to authenticated;

-- The person behind the current auth user (null for unknown users).
create function private.me() returns uuid
language sql stable security definer set search_path = '' as $$
  select d.person_id from public.devices d where d.user_id = auth.uid()
$$;

-- True if the current person and `other` share at least one circle.
create function private.shares_circle(other uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.circle_members a
    join public.circle_members b on b.circle_id = a.circle_id
    where a.person_id = private.me() and b.person_id = other
  )
$$;

create function private.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select p.is_admin from public.persons p where p.id = private.me()), false)
$$;

-- True if the current person may give this wish (someone else's open wish in a shared circle).
create function private.can_give(wish uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.wishes w
    where w.id = wish
      and w.owner_id <> private.me()
      and w.deleted_at is null
      and w.gifted_at is null
      and private.shares_circle(w.owner_id)
  )
$$;

-- True if the current person may see reservations/chat of the list owned by `owner`.
create function private.is_giver_of(owner uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select owner <> private.me() and private.shares_circle(owner)
$$;

revoke all on all functions in schema private from public, anon;
grant execute on all functions in schema private to authenticated;

-- Row level security everywhere.
alter table public.circles enable row level security;
alter table public.persons enable row level security;
alter table public.circle_members enable row level security;
alter table public.invites enable row level security;
alter table public.devices enable row level security;
alter table public.wishes enable row level security;
alter table public.reservations enable row level security;
alter table public.messages enable row level security;

-- Explicit table privileges (nothing for anon).
revoke all on all tables in schema public from anon, authenticated;
grant select on public.circles, public.persons, public.circle_members, public.devices to authenticated;
grant select, insert on public.wishes to authenticated;
grant update (title, url, price, note, image_path, favorite) on public.wishes to authenticated;
grant select, insert, delete on public.reservations to authenticated;
grant select, insert, delete on public.messages to authenticated;
-- invites: no direct access at all, only through functions.

create policy circles_select on public.circles for select to authenticated
using (exists (
  select 1 from public.circle_members m
  where m.circle_id = circles.id and m.person_id = (select private.me())
));

create policy circle_members_select on public.circle_members for select to authenticated
using (circle_id in (
  select m.circle_id from public.circle_members m where m.person_id = (select private.me())
));

create policy persons_select on public.persons for select to authenticated
using (id = (select private.me()) or private.shares_circle(id));

create policy devices_select on public.devices for select to authenticated
using (user_id = (select auth.uid()));

-- Wishes: the owner sees only open wishes; givers also see deleted (reserved) and gifted ones.
create policy wishes_select on public.wishes for select to authenticated
using (
  (owner_id = (select private.me()) and deleted_at is null and gifted_at is null)
  or private.is_giver_of(owner_id)
);

create policy wishes_insert on public.wishes for insert to authenticated
with check (owner_id = (select private.me()) and deleted_at is null and gifted_at is null);

create policy wishes_update on public.wishes for update to authenticated
using (owner_id = (select private.me()) and deleted_at is null and gifted_at is null)
with check (owner_id = (select private.me()));

-- Reservations: never visible to the list owner.
create policy reservations_select on public.reservations for select to authenticated
using (exists (
  select 1 from public.wishes w where w.id = reservations.wish_id and private.is_giver_of(w.owner_id)
));

create policy reservations_insert on public.reservations for insert to authenticated
with check (reserved_by = (select private.me()) and private.can_give(wish_id));

create policy reservations_delete on public.reservations for delete to authenticated
using (reserved_by = (select private.me()));

-- Chat per list: only the givers of that list.
create policy messages_select on public.messages for select to authenticated
using (private.is_giver_of(list_owner_id));

create policy messages_insert on public.messages for insert to authenticated
with check (author_id = (select private.me()) and private.is_giver_of(list_owner_id));

create policy messages_delete on public.messages for delete to authenticated
using (author_id = (select private.me()));
