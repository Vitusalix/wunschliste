-- Way back from 026_news.sql: everything as before 026. The notes themselves are gone with their table.
drop function if exists public.admin_news_save(text, uuid);
drop function if exists public.admin_news_delete(uuid);
drop function if exists public.news_set_tr(uuid, jsonb);
drop function if exists private.pulse_everyone();
drop table if exists public.news;
