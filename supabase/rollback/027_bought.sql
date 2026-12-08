-- Way back from 027_bought.sql: the ticks go with the table.
drop trigger if exists gifts_drop_bought on public.gifts;
drop function if exists private.drop_bought_of_gift();
drop function if exists public.set_bought(uuid, uuid, boolean);
drop table if exists public.bought;
