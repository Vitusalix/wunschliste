-- Way back from 020_mail_lang.sql. All mails go out in German again (the mail function falls back by itself).
drop function if exists public.mail_langs(text[]);
