-- 021: feedback and error reports, like a small ticket system.
-- Two plain tables that the admins (and later 00 by SQL) read:
--   public.feedback    what a person wrote: kind, text, the kind of page, device, app version, language, status, answer
--   public.app_errors  unexpected errors the app reports by itself, the same ones counted in one row
-- The secret stays: nothing here says whose list was open or which wish; the app sends only the kind of page
-- ("list", "chat" ...), never a person or wish, and errors carry no times, only days. Admins read the tickets, so the form
-- asks people not to write about gifts. Nobody reads or writes the tables directly, only through the functions below.

-- ---------- feedback ----------

create table public.feedback (
  id uuid primary key default gen_random_uuid(),
  person_id uuid not null references public.persons(id) on delete cascade,
  kind text not null check (kind in ('bug', 'annoy', 'idea')),
  body text not null check (char_length(btrim(body)) between 1 and 2000),
  page text check (page ~ '^[a-z]{1,20}$'),
  device text check (char_length(device) <= 60),
  app_version text check (char_length(app_version) <= 20),
  lang text check (lang in ('de', 'en')),
  status text not null default 'new' check (status in ('new', 'doing', 'done', 'dropped')),
  answer text check (char_length(answer) <= 1000),
  answered_at timestamptz,
  answer_seen boolean not null default true, -- false: an answer or a new status waits for its person
  mailed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index feedback_person_idx on public.feedback (person_id);

-- ---------- errors ----------

-- One row per kind of error, place, message and app version. `count` grows, `mailed` is how many the daily mail has
-- already told about. Days only, no times. A device stands in error_devices only to count how many devices it hit.
create table public.app_errors (
  id uuid primary key default gen_random_uuid(),
  key text not null unique check (key ~ '^[0-9a-f]{32}$'),
  kind text not null check (kind in ('error', 'promise', 'server')),
  place text not null check (char_length(place) between 1 and 200),
  message text not null check (char_length(message) <= 200),
  page text check (page ~ '^[a-z]{1,20}$'),
  device text check (char_length(device) <= 60),
  app_version text check (char_length(app_version) <= 20),
  count integer not null default 1,
  devices integer not null default 1,
  mailed integer not null default 0,
  first_day date not null default (now() at time zone 'Europe/Berlin')::date,
  last_day date not null default (now() at time zone 'Europe/Berlin')::date,
  status text not null default 'new' check (status in ('new', 'doing', 'done', 'dropped'))
);

create table private.error_devices (
  error_id uuid not null references public.app_errors(id) on delete cascade,
  user_id uuid not null,
  primary key (error_id, user_id)
);

-- How much a device has reported today, so a broken device cannot fill the table.
create table private.report_quota (
  user_id uuid not null,
  day date not null,
  kind text not null check (kind in ('feedback', 'error', 'new_error')),
  used integer not null default 0,
  primary key (user_id, day, kind)
);

alter table public.feedback enable row level security;
alter table public.app_errors enable row level security;
alter table private.error_devices enable row level security;
alter table private.report_quota enable row level security;
revoke all on public.feedback, public.app_errors from public, anon, authenticated;
revoke all on private.error_devices, private.report_quota from public, anon, authenticated;

-- Counts and answers whether there is room for one more today (most: per device and day).
create function private.report_spend(what text, most integer) returns boolean
language plpgsql set search_path = '' as $$
declare
  today date := (now() at time zone 'Europe/Berlin')::date;
  now_used integer;
begin
  delete from private.report_quota q where q.day < today - 2;
  insert into private.report_quota as q (user_id, day, kind, used) values (auth.uid(), today, what, 1)
  on conflict (user_id, day, kind) do update set used = q.used + 1
  returning q.used into now_used;
  return now_used <= most;
end;
$$;

-- ---------- for every signed-in person ----------

-- New feedback; at most 10 a day per device. Returns its id (for the mail to the admins).
create function public.feedback_send(kind text, body text, page text, device text, app_version text, lang text)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  who uuid := private.me();
  new_id uuid;
begin
  if who is null then raise exception 'unknown person'; end if;
  if not private.report_spend('feedback', 10) then raise exception 'too many'; end if;
  insert into public.feedback (person_id, kind, body, page, device, app_version, lang)
  values (who, kind, btrim(body), nullif(page, ''), left(device, 60), left(app_version, 20), lang)
  returning id into new_id;
  return new_id;
end;
$$;

-- The own tickets, newest first, with status and answer.
create function public.feedback_mine()
returns table (id uuid, kind text, body text, status text, answer text, answered_at timestamptz, answer_seen boolean,
  created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select f.id, f.kind, f.body, f.status, f.answer, f.answered_at, f.answer_seen, f.created_at
  from public.feedback f where f.person_id = private.me()
  order by f.created_at desc
$$;

-- How many own tickets have news (for the dot at the "?").
create function public.feedback_news() returns integer
language sql stable security definer set search_path = '' as $$
  select count(*)::integer from public.feedback f where f.person_id = private.me() and not f.answer_seen
$$;

create function public.feedback_seen() returns void
language sql security definer set search_path = '' as $$
  update public.feedback f set answer_seen = true where f.person_id = private.me() and not f.answer_seen
$$;

-- An unexpected error, without content (the app strips names, ids and quoted text). The same one only counts up.
-- At most 300 reports and 20 new kinds a day per device; more is dropped without a word. 90 days later it is gone.
create function public.report_error(kind text, place text, message text, page text, device text, app_version text)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  k text := md5(concat_ws(chr(31), kind, place, message, app_version));
  today date := (now() at time zone 'Europe/Berlin')::date;
  row_id uuid;
begin
  if private.me() is null then return; end if;
  if not private.report_spend('error', 300) then return; end if;
  delete from public.app_errors e where e.last_day < today - 90;
  select e.id into row_id from public.app_errors e where e.key = k for update;
  if row_id is null then
    if not private.report_spend('new_error', 20) then return; end if;
    insert into public.app_errors (key, kind, place, message, page, device, app_version)
    values (k, kind, left(place, 200), left(coalesce(message, ''), 200), nullif(page, ''), left(device, 60),
      left(app_version, 20))
    on conflict (key) do nothing
    returning id into row_id;
    if row_id is null then select e.id into row_id from public.app_errors e where e.key = k; end if;
    insert into private.error_devices (error_id, user_id) values (row_id, auth.uid()) on conflict do nothing;
    return;
  end if;
  insert into private.error_devices (error_id, user_id) values (row_id, auth.uid()) on conflict do nothing;
  update public.app_errors e
  set count = e.count + 1, last_day = today,
    devices = (select count(*) from private.error_devices d where d.error_id = row_id),
    status = case when e.status = 'done' then 'new' else e.status end -- back again although fixed
  where e.id = row_id;
end;
$$;

-- ---------- admins ----------

create function public.admin_feedback_list()
returns table (id uuid, person_id uuid, person_name text, kind text, body text, page text, device text, app_version text,
  lang text, status text, answer text, answered_at timestamptz, created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'admin only'; end if;
  return query
  select f.id, f.person_id, p.display_name, f.kind, f.body, f.page, f.device, f.app_version, f.lang, f.status, f.answer,
    f.answered_at, f.created_at
  from public.feedback f join public.persons p on p.id = f.person_id
  order by (f.status in ('done', 'dropped')), f.created_at desc;
end;
$$;

-- Status and answer together. A changed answer or status shows up as news for the person.
create function public.admin_feedback_set(ticket uuid, new_status text, new_answer text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  cleaned text := nullif(btrim(coalesce(new_answer, '')), '');
begin
  if not private.is_admin() then raise exception 'admin only'; end if;
  update public.feedback f
  set status = new_status, answer = cleaned,
    answered_at = case when cleaned is distinct from f.answer then case when cleaned is null then null else now() end
      else f.answered_at end,
    answer_seen = f.answer_seen and cleaned is not distinct from f.answer and new_status = f.status,
    updated_at = now()
  where f.id = ticket;
  if not found then raise exception 'unknown ticket'; end if;
end;
$$;

create function public.admin_errors_list()
returns table (id uuid, kind text, place text, message text, page text, device text, app_version text, count integer,
  devices integer, first_day date, last_day date, status text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'admin only'; end if;
  return query
  select e.id, e.kind, e.place, e.message, e.page, e.device, e.app_version, e.count, e.devices, e.first_day, e.last_day,
    e.status
  from public.app_errors e
  order by (e.status in ('done', 'dropped')), e.last_day desc, e.count desc;
end;
$$;

create function public.admin_error_set(error uuid, new_status text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'admin only'; end if;
  update public.app_errors e set status = new_status where e.id = error;
  if not found then raise exception 'unknown error'; end if;
end;
$$;

-- How many tickets are new (for the badge at "Verwaltung").
create function public.admin_feedback_new() returns integer
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then return 0; end if;
  return (select count(*)::integer from public.feedback f where f.status = 'new');
end;
$$;

-- ---------- for the mail function ----------

-- Called as the device that wrote it: true once for an own new ticket, so one mail per ticket at most.
create function public.feedback_mail_take(ticket uuid) returns text
language sql security definer set search_path = '' as $$
  update public.feedback f set mailed_at = now()
  where f.id = ticket and f.person_id = private.me() and f.mailed_at is null
  returning f.kind
$$;

-- Server only: the confirmed addresses of all admins and their language.
create function public.mail_admin_addresses() returns table (mail text, lang text)
language sql stable security definer set search_path = '' as $$
  select a.address, p.lang from private.mail_addresses a join public.persons p on p.id = a.person_id
  where p.is_admin and a.address is not null
$$;

-- Server only, once a day: the errors since the last daily mail, each told about once. Empty: no mail.
create function public.mail_errors_take() returns table (kind text, place text, message text, app_version text, new_count integer,
  devices integer)
language sql security definer set search_path = '' as $$
  with due as (
    select e.id, e.count - e.mailed as fresh from public.app_errors e
    where e.count > e.mailed and e.status <> 'dropped'
    for update
  ), told as (
    update public.app_errors e set mailed = e.count from due
    where e.id = due.id
    returning e.kind, e.place, e.message, e.app_version, due.fresh, e.devices
  )
  select t.kind, t.place, t.message, t.app_version, t.fresh::integer, t.devices from told t
  order by t.fresh desc
$$;

-- ---------- rights ----------

revoke all on function private.report_spend(text, integer) from public, anon, authenticated;
revoke all on function public.feedback_send(text, text, text, text, text, text), public.feedback_mine(),
  public.feedback_news(), public.feedback_seen(), public.report_error(text, text, text, text, text, text),
  public.admin_feedback_list(), public.admin_feedback_set(uuid, text, text), public.admin_errors_list(),
  public.admin_error_set(uuid, text), public.admin_feedback_new(), public.feedback_mail_take(uuid),
  public.mail_admin_addresses(), public.mail_errors_take() from public, anon, authenticated;
grant execute on function public.feedback_send(text, text, text, text, text, text), public.feedback_mine(),
  public.feedback_news(), public.feedback_seen(), public.report_error(text, text, text, text, text, text),
  public.admin_feedback_list(), public.admin_feedback_set(uuid, text, text), public.admin_errors_list(),
  public.admin_error_set(uuid, text), public.admin_feedback_new(), public.feedback_mail_take(uuid) to authenticated;
grant execute on function public.mail_admin_addresses(), public.mail_errors_take() to service_role;
