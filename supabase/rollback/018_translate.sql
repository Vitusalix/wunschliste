-- Way back from 018_translate.sql. The texts stay; only their translations and the chosen languages are forgotten.
drop function if exists public.gift_set_tr(uuid, jsonb);
drop function if exists public.gift_tr_list();
drop function if exists public.message_set_tr(uuid, jsonb);
drop function if exists public.set_my_lang(text);
drop trigger if exists gifts_tr_fresh on public.gifts;
drop trigger if exists wishes_tr_fresh on public.wishes;
alter table public.gifts drop column if exists tr;
alter table public.messages drop column if exists tr;
alter table public.wishes drop column if exists tr;
alter table public.persons drop column if exists lang;
drop function if exists private.keep_tr_fresh();
drop function if exists private.tr_ok(jsonb);
