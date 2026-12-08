-- Way back from 028_feedback_push.sql.
drop function if exists public.feedback_push_take(uuid);
alter table public.feedback drop column if exists pushed_at;
