-- Way back from 019_photos.sql. Everybody shows the first letter again.
-- The bucket person-photos and its files stay: Supabase deletes files only through the Storage API. Without the
-- rules below nobody can read them any more; empty and delete the bucket in the dashboard if wanted.
drop function if exists public.set_my_photo(text);
drop policy if exists person_photos_select on storage.objects;
drop policy if exists person_photos_insert on storage.objects;
drop policy if exists person_photos_delete on storage.objects;
alter table public.persons drop column if exists photo_path;
