-- Several pictures per wish (up to 6). Additive: image_path stays until all clients use image_paths,
-- then 008 copies leftovers over and drops it.
alter table public.wishes
  add column image_paths text[] not null default '{}'
  check (cardinality(image_paths) <= 6);

update public.wishes set image_paths = array[image_path] where image_path is not null;

grant update (image_paths) on public.wishes to authenticated;
