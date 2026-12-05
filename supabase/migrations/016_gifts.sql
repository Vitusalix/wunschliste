-- 016: gift ideas. Anyone in a circle can note an idea for someone else of that circle; the others of the circle see
-- it, one of them can say "I'll get it". The person the idea is for must never learn anything of it: not the idea,
-- not that there is one, not a picture, not a pulse, not an error that differs from "there is nothing".
-- So nobody reads or writes the table directly: everything goes through the functions below, and whatever a caller
-- may not see answers exactly like an id that does not exist. Reading through a function also keeps row estimates
-- (count=planned) away from the table. Pictures go to their own private bucket, never to wish-images (the gifted
-- person may read there).

create table public.gifts (
  id uuid primary key default gen_random_uuid(),
  circle_id uuid not null references public.circles(id) on delete cascade,
  recipient_id uuid not null references public.persons(id) on delete cascade,
  created_by uuid not null references public.persons(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 120),
  url text check (url is null or (url ~* '^https?://' and char_length(url) <= 2000)),
  price text check (price is null or char_length(price) <= 30),
  note text check (note is null or char_length(note) <= 1000),
  image_paths text[] not null default '{}' check (cardinality(image_paths) <= 6),
  buyer_id uuid references public.persons(id) on delete set null,
  gifted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (created_by <> recipient_id)
);
create index gifts_circle_recipient_idx on public.gifts (circle_id, recipient_id);
create index gifts_recipient_idx on public.gifts (recipient_id);
create index gifts_created_by_idx on public.gifts (created_by);
create index gifts_buyer_idx on public.gifts (buyer_id);

create trigger gifts_touch before update on public.gifts
for each row execute function public.touch_updated_at();

alter table public.gifts enable row level security;
revoke all on public.gifts from public, anon, authenticated;

-- I am in the circle, the gifted person is in the circle, and I am not them.
create function private.sees_gift(recipient uuid, circle uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(recipient <> private.me(), false)
    and exists (select 1 from public.circle_members m where m.circle_id = circle and m.person_id = private.me())
    and exists (select 1 from public.circle_members m where m.circle_id = circle and m.person_id = recipient)
$$;

-- Pictures lie in "<circle>/<gifted person>/<who added it>/<file>".
create function private.sees_gift_file(name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select private.sees_gift(f[2]::uuid, f[1]::uuid)
    from (select storage.foldername(name) as f) x
    where cardinality(x.f) = 3
      and x.f[1] ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      and x.f[2] ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  ), false)
$$;

-- Every picture of an idea lies in the folder of whoever adds it, for this circle and this person.
create function private.gift_paths_ok(paths text[], circle uuid, recipient uuid, maker uuid) returns boolean
language sql immutable set search_path = '' as $$
  select coalesce(bool_and(p ~ ('^' || circle || '/' || recipient || '/' || maker || '/[A-Za-z0-9-]{1,64}\.(jpg|webp|png)$')), true)
  from unnest(paths) p
$$;

-- The one answer for everything a caller may not touch, the same as for an id that was never there.
create function private.gift_unknown() returns void
language plpgsql set search_path = '' as $$
begin
  raise exception 'gift not found' using errcode = 'P0002';
end;
$$;

-- Ideas I may see, for every circle I am in. Never one for me.
create function public.gift_list()
returns table (id uuid, circle_id uuid, recipient_id uuid, created_by uuid, title text, url text, price text, note text,
  image_paths text[], buyer_id uuid, gifted_at timestamptz, created_at timestamptz, updated_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select g.id, g.circle_id, g.recipient_id, g.created_by, g.title, g.url, g.price, g.note, g.image_paths, g.buyer_id,
    g.gifted_at, g.created_at, g.updated_at
  from public.gifts g
  where g.circle_id in (select private.my_circles()) and private.sees_gift(g.recipient_id, g.circle_id)
  order by g.created_at, g.id
$$;

create function public.gift_add(circle uuid, recipient uuid, title text, url text default null, price text default null,
  note text default null, image_paths text[] default '{}') returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.me();
  made uuid;
begin
  if not private.sees_gift(recipient, circle) then perform private.gift_unknown(); end if;
  if not private.gift_paths_ok(coalesce(image_paths, '{}'), circle, recipient, me) then raise exception 'bad picture path'; end if;
  insert into public.gifts (circle_id, recipient_id, created_by, title, url, price, note, image_paths)
  values (circle, recipient, me, title, url, price, note, coalesce(image_paths, '{}'))
  returning id into made;
  return made;
end;
$$;

-- Only who added the idea changes it.
create function public.gift_update(gift uuid, title text, url text default null, price text default null,
  note text default null, image_paths text[] default '{}') returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.me();
  g public.gifts;
begin
  select * into g from public.gifts x where x.id = gift and x.created_by = me and private.sees_gift(x.recipient_id, x.circle_id);
  if not found then perform private.gift_unknown(); end if;
  if not private.gift_paths_ok(coalesce(image_paths, '{}'), g.circle_id, g.recipient_id, me) then raise exception 'bad picture path'; end if;
  update public.gifts x set title = gift_update.title, url = gift_update.url, price = gift_update.price, note = gift_update.note,
    image_paths = coalesce(gift_update.image_paths, '{}')
  where x.id = gift;
end;
$$;

-- Only who added the idea deletes it. The app removes its pictures afterwards.
create function public.gift_delete(gift uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.gifts x
  where x.id = gift and x.created_by = private.me() and private.sees_gift(x.recipient_id, x.circle_id);
  if not found then perform private.gift_unknown(); end if;
end;
$$;

-- "I'll get it" (or no longer). Anyone of the circle but the gifted person; giving back is for the buyer only.
create function public.gift_buy(gift uuid, buy boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.me();
  g public.gifts;
begin
  if not exists (select 1 from public.gifts x where x.id = gift and private.sees_gift(x.recipient_id, x.circle_id)) then
    perform private.gift_unknown();
  end if;
  select * into g from public.gifts x where x.id = gift for update;
  if not found then perform private.gift_unknown(); end if;
  if buy then
    if g.buyer_id = me then return; end if;
    if g.buyer_id is not null then raise exception 'someone else gets it' using errcode = 'P0001'; end if;
    update public.gifts x set buyer_id = me where x.id = gift;
  else
    if g.buyer_id is distinct from me then raise exception 'not yours' using errcode = 'P0001'; end if;
    update public.gifts x set buyer_id = null, gifted_at = null where x.id = gift;
  end if;
end;
$$;

-- The buyer marks the present as handed over (or takes that back).
create function public.gift_gifted(gift uuid, gifted boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.gifts x set gifted_at = case when gifted then coalesce(x.gifted_at, now()) end
  where x.id = gift and x.buyer_id = private.me() and private.sees_gift(x.recipient_id, x.circle_id);
  if not found then perform private.gift_unknown(); end if;
end;
$$;

-- Pulse for everyone of the circle but the gifted person. Same rules as private.pulse (010): never wait, never fail.
create function private.pulse_circles(circles uuid[], recipients uuid[]) returns void
language sql set search_path = '' as $$
  with due as (
    select p.id from public.pulses p
    where p.person_id in (
      select m.person_id
      from unnest(circles, recipients) c(circle_id, recipient_id)
      join public.circle_members m on m.circle_id = c.circle_id and m.person_id <> c.recipient_id
    )
    order by p.id
    for update skip locked
  )
  update public.pulses p set changed_at = clock_timestamp() from due where due.id = p.id
$$;

create function private.pulse_gifts() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  circles uuid[];
  recipients uuid[];
begin
  if tg_op = 'INSERT' then
    select array_agg(r.circle_id), array_agg(r.recipient_id) into circles, recipients from new_rows r;
  elsif tg_op = 'DELETE' then
    select array_agg(r.circle_id), array_agg(r.recipient_id) into circles, recipients from old_rows r;
  else
    select array_agg(r.circle_id), array_agg(r.recipient_id) into circles, recipients
    from (select * from old_rows union all select * from new_rows) r;
  end if;
  if circles is not null then
    perform private.pulse_circles(circles, recipients);
  end if;
  return null;
end;
$$;

create trigger gifts_pulse_insert after insert on public.gifts
referencing new table as new_rows for each statement execute function private.pulse_gifts();
create trigger gifts_pulse_update after update on public.gifts
referencing old table as old_rows new table as new_rows for each statement execute function private.pulse_gifts();
create trigger gifts_pulse_delete after delete on public.gifts
referencing old table as old_rows for each statement execute function private.pulse_gifts();

-- Rights: the storage rules call the two checks as the signed-in user; everything else is internal.
revoke all on function private.sees_gift(uuid, uuid), private.sees_gift_file(text), private.gift_paths_ok(text[], uuid, uuid, uuid),
  private.gift_unknown(), private.pulse_circles(uuid[], uuid[]), private.pulse_gifts() from public, anon, authenticated;
grant execute on function private.sees_gift(uuid, uuid), private.sees_gift_file(text) to authenticated;
revoke all on function public.gift_list(), public.gift_add(uuid, uuid, text, text, text, text, text[]),
  public.gift_update(uuid, text, text, text, text, text[]), public.gift_delete(uuid), public.gift_buy(uuid, boolean),
  public.gift_gifted(uuid, boolean) from public, anon, authenticated;
grant execute on function public.gift_list(), public.gift_add(uuid, uuid, text, text, text, text, text[]),
  public.gift_update(uuid, text, text, text, text, text[]), public.gift_delete(uuid), public.gift_buy(uuid, boolean),
  public.gift_gifted(uuid, boolean) to authenticated;

-- Pictures of ideas: private bucket, read by whoever sees the idea, written only into one's own folder.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('gift-images', 'gift-images', false, 1048576, array['image/jpeg', 'image/webp', 'image/png'])
on conflict (id) do nothing;

create policy gift_images_select on storage.objects for select to authenticated
using (bucket_id = 'gift-images' and private.sees_gift_file(name));

create policy gift_images_insert on storage.objects for insert to authenticated
with check (
  bucket_id = 'gift-images'
  and (storage.foldername(name))[3] = (select private.me())::text
  and private.sees_gift_file(name)
);

create policy gift_images_delete on storage.objects for delete to authenticated
using (
  bucket_id = 'gift-images'
  and (storage.foldername(name))[3] = (select private.me())::text
  and private.sees_gift_file(name)
);
