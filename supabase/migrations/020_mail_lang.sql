-- Mails in the language each person reads (018: persons.lang). The mail function knows only addresses for reminders and
-- announcements; this tells it the language of each confirmed address. Only for the server (service_role), never for a
-- device: it would tell who is behind an address. Unknown addresses simply get no row, and the mail goes out in German.

create function public.mail_langs(mails text[]) returns table (mail text, lang text)
language sql stable security definer set search_path = '' as $$
  select distinct on (a.address) a.address, p.lang
  from private.mail_addresses a
  join public.persons p on p.id = a.person_id
  where a.address = any (mails)
  order by a.address, p.lang
$$;

revoke all on function public.mail_langs(text[]) from public, anon, authenticated;
grant execute on function public.mail_langs(text[]) to service_role;
