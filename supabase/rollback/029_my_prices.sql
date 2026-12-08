-- Way back from 029_my_prices.sql: own prices and budgets go with their tables.
drop trigger if exists gifts_drop_my_price on public.gifts;
drop function if exists private.drop_my_price_of_gift();
drop function if exists public.set_my_price(uuid, uuid, integer);
drop function if exists public.set_my_budget(integer, uuid);
drop table if exists public.my_prices;
drop table if exists public.my_budget;
