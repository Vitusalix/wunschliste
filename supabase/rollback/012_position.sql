-- Takes 012_position.sql back. Only the order is lost; the app then sorts by time again.
drop function public.reorder_wishes(uuid[]);
drop trigger wishes_place on public.wishes;
drop function private.place_wish();
alter table public.wishes drop column position;
drop table private.places;
