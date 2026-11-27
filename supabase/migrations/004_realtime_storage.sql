-- Live updates (Realtime checks the row level security of every subscriber)
alter publication supabase_realtime add table public.wishes, public.reservations, public.messages;

-- Optional wish pictures: private bucket, one folder per person ("<person id>/<file>").
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('wish-images', 'wish-images', false, 1048576, array['image/jpeg', 'image/webp', 'image/png'])
on conflict (id) do nothing;

create function private.shares_circle_text(folder text) returns boolean
language sql stable security definer set search_path = '' as $$
  select case
    when folder ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      then private.shares_circle(folder::uuid)
    else false
  end
$$;
revoke all on function private.shares_circle_text(text) from public, anon;
grant execute on function private.shares_circle_text(text) to authenticated;

create policy wish_images_select on storage.objects for select to authenticated
using (
  bucket_id = 'wish-images'
  and (
    (storage.foldername(name))[1] = (select private.me())::text
    or private.shares_circle_text((storage.foldername(name))[1])
  )
);

create policy wish_images_insert on storage.objects for insert to authenticated
with check (
  bucket_id = 'wish-images'
  and (storage.foldername(name))[1] = (select private.me())::text
);

create policy wish_images_delete on storage.objects for delete to authenticated
using (
  bucket_id = 'wish-images'
  and (storage.foldername(name))[1] = (select private.me())::text
);
