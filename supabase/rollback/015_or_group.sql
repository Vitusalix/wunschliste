-- Way back from 015_or_group.sql. The wishes stay; only their grouping is forgotten.
drop trigger if exists wishes_or_group on public.wishes;
drop function if exists private.check_or_group();
drop index if exists public.wishes_or_group_idx;
alter table public.wishes drop column if exists or_group;
