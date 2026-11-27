-- Run after the multi-picture client is live: copy pictures written by older clients into image_paths.
-- The old image_path column stays for now (old cached app versions may still write it) and is
-- cleared by the new client on every save. Drop it later with:
--   alter table public.wishes drop column image_path;
update public.wishes
set image_paths = array[image_path]
where image_path is not null and cardinality(image_paths) = 0;
