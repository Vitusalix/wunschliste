-- Way back from 021_feedback.sql. Deletes all feedback and error reports with their tables.
drop function if exists public.feedback_send(text, text, text, text, text, text);
drop function if exists public.feedback_mine();
drop function if exists public.feedback_news();
drop function if exists public.feedback_seen();
drop function if exists public.report_error(text, text, text, text, text, text);
drop function if exists public.admin_feedback_list();
drop function if exists public.admin_feedback_set(uuid, text, text);
drop function if exists public.admin_errors_list();
drop function if exists public.admin_error_set(uuid, text);
drop function if exists public.admin_feedback_new();
drop function if exists public.feedback_mail_take(uuid);
drop function if exists public.mail_admin_addresses();
drop function if exists public.mail_errors_take();
drop function if exists private.report_spend(text, integer);
drop table if exists private.report_quota;
drop table if exists private.error_devices;
drop table if exists public.app_errors;
drop table if exists public.feedback;
