-- Way back from 014_mail.sql. Removes every address, code, event and reminder record that came with it.
drop function if exists public.mail_reminders_take(), public.mail_event_addresses(uuid), public.admin_invite_mail_allow(text, integer),
  public.mail_code_new(uuid, text), public.admin_event_announce(uuid), public.admin_event_delete(uuid),
  public.admin_event_save(uuid, uuid, text, integer, integer, integer, uuid), public.event_next(integer, integer, integer, date),
  public.mail_delete(boolean), public.mail_confirm(text), public.mail_mine(),
  private.mail_circle_addresses(uuid, uuid), private.event_on(integer, integer, integer),
  private.mail_spend(uuid, text, integer, integer), private.mail_code_hash(uuid, text), private.mail_clean(text);
drop table if exists private.mail_reminders, public.events, private.mail_quota, private.mail_addresses;
