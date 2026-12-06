-- Profile photos (Vitus, 05.12.2026: own private bucket, each person only for themselves, cut out by hand).
-- A photo lies in "<person>/<file>.jpg" in the private bucket person-photos. Whoever shares a circle with the person
-- may read it, as with wish pictures; only the person puts or removes it. Which file is the photo stands in
-- persons.photo_path, set only through set_my_photo(), which checks that the file is there and is one's own.
-- The app shrinks and re-encodes the picture, so no location or camera data travels along.

alter table public.persons add column photo_path text
  check (photo_path is null or photo_path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.jpg$');

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('person-photos', 'person-photos', false, 524288, array['image/jpeg'])
on conflict (id) do nothing;

create policy person_photos_select on storage.objects for select to authenticated
using (
  bucket_id = 'person-photos'
  and (
    (storage.foldername(name))[1] = (select private.me())::text
    or private.shares_circle_text((storage.foldername(name))[1])
  )
);

create policy person_photos_insert on storage.objects for insert to authenticated
with check (bucket_id = 'person-photos' and (storage.foldername(name))[1] = (select private.me())::text);

create policy person_photos_delete on storage.objects for delete to authenticated
using (bucket_id = 'person-photos' and (storage.foldername(name))[1] = (select private.me())::text);

-- path null: no photo any more. Otherwise the file must be one's own and already uploaded.
-- Everybody who sees the person gets a pulse, so the new face shows without waiting.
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
