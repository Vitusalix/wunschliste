-- Way back from 025_caretakers.sql. Wishes and photos caretakers made meanwhile stay; only the rights go.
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
  end if;
  return null;
end;
$$;

drop policy person_photos_delete on storage.objects;
create policy person_photos_delete on storage.objects for delete to authenticated
using (bucket_id = 'person-photos' and (storage.foldername(name))[1] = (select private.me())::text);
drop policy person_photos_insert on storage.objects;
create policy person_photos_insert on storage.objects for insert to authenticated
with check (bucket_id = 'person-photos' and (storage.foldername(name))[1] = (select private.me())::text);
drop policy wish_images_delete on storage.objects;
create policy wish_images_delete on storage.objects for delete to authenticated
using (bucket_id = 'wish-images' and (storage.foldername(name))[1] = (select private.me())::text);
drop policy wish_images_insert on storage.objects;
create policy wish_images_insert on storage.objects for insert to authenticated
with check (bucket_id = 'wish-images' and (storage.foldername(name))[1] = (select private.me())::text);

drop function public.set_my_photo(text, uuid);
create function public.set_my_photo(path text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.me();
begin
  if me is null then raise exception 'not allowed' using errcode = '42501'; end if;
  if path is not null and not (
    path like me::text || '/%'
    and path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.jpg$'
    and exists (select 1 from storage.objects o where o.bucket_id = 'person-photos' and o.name = path)
  ) then
    raise exception 'photo not found' using errcode = 'P0002';
  end if;
  update public.persons p set photo_path = path where p.id = me;
  perform private.pulse(array[me], me);
end;
$$;
revoke all on function public.set_my_photo(text) from public, anon, authenticated;
grant execute on function public.set_my_photo(text) to authenticated;

drop function public.reorder_wishes(uuid[], uuid);
create function public.reorder_wishes(ids uuid[]) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.me();
begin
  if me is null then
    raise exception 'unknown person';
  end if;
  perform 1 from private.places where person_id = me for update;
  update public.wishes w set position = n.place
  from (
    select o.id, row_number() over (order by i.nr nulls last, o.position, o.created_at, o.id) as place
    from public.wishes o
    left join (
      select x.id, min(x.nr) as nr from unnest(ids) with ordinality x(id, nr) group by x.id
    ) i on i.id = o.id
    where o.owner_id = me and o.deleted_at is null and o.gifted_at is null
  ) n
  where n.id = w.id and w.position <> n.place;
end;
$$;
revoke all on function public.reorder_wishes(uuid[]) from public, anon;
grant execute on function public.reorder_wishes(uuid[]) to authenticated;

create or replace function public.delete_wish(wish uuid) returns void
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

alter policy wishes_update on public.wishes
using (owner_id = (select private.me()) and deleted_at is null and gifted_at is null)
with check (owner_id = (select private.me()));
alter policy wishes_insert on public.wishes
with check (owner_id = (select private.me()) and deleted_at is null and gifted_at is null);

drop function public.admin_set_caretaker(uuid, uuid, boolean);
drop table public.caretakers;
drop function private.may_set_photo_text(text), private.may_set_photo(uuid), private.cares_for_text(text), private.cares_for(uuid);
