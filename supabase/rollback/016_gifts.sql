-- Way back from 016_gifts.sql. All gift ideas are gone afterwards.
-- The bucket gift-images and its files stay: Supabase deletes files only through the Storage API. Without the rules
-- below nobody can read them any more; empty and delete the bucket in the dashboard if wanted.
drop policy if exists gift_images_select on storage.objects;
drop policy if exists gift_images_insert on storage.objects;
drop policy if exists gift_images_delete on storage.objects;
drop table if exists public.gifts;
drop function if exists public.gift_list();
drop function if exists public.gift_add(uuid, uuid, text, text, text, text, text[]);
drop function if exists public.gift_update(uuid, text, text, text, text, text[]);
drop function if exists public.gift_delete(uuid);
drop function if exists public.gift_buy(uuid, boolean);
drop function if exists public.gift_gifted(uuid, boolean);
drop function if exists private.pulse_gifts();
drop function if exists private.pulse_circles(uuid[], uuid[]);
drop function if exists private.gift_unknown();
drop function if exists private.gift_paths_ok(text[], uuid, uuid, uuid);
drop function if exists private.sees_gift_file(text);
drop function if exists private.sees_gift(uuid, uuid);
