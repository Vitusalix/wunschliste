-- Mail, for three things only: the group invitation link sent to typed-in addresses, the announcement of an event the
-- admins create, and the reminders three weeks and one week before it. Everything else stays push.
-- A mail never says more than that: no wish, no chat, no name of an event, just a neutral subject and the link to the app.
-- An own address is voluntary, confirmed with a 6-digit code, and nobody but its owner can read it, admins included.
-- Only the edge function `mail` reads addresses, as service role, and only through the functions at the end.
-- The person an event is about (the birthday child) never gets a mail about it.

-- ---------- own address ----------

-- For nobody to read. `address` is the confirmed one; `pending` waits for its code and replaces it once confirmed.
create table private.mail_addresses (
  person_id uuid primary key references public.persons(id) on delete cascade,
  address text check (address ~ '^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$' and char_length(address) <= 254),
  pending text check (pending ~ '^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$' and char_length(pending) <= 254),
  code_hash text check (code_hash ~ '^[0-9a-f]{64}$'),
  code_expires_at timestamptz,
  tries integer not null default 0,
  check (address is not null or pending is not null),
  check ((pending is null) = (code_hash is null))
);

-- How many mails somebody has caused today, so that a lost device cannot send hundreds.
create table private.mail_quota (
  person_id uuid not null references public.persons(id) on delete cascade,
  day date not null,
  kind text not null check (kind in ('code', 'invite')),
  used integer not null default 0,
  primary key (person_id, day, kind)
);

alter table private.mail_addresses enable row level security;
alter table private.mail_quota enable row level security;
revoke all on private.mail_addresses, private.mail_quota from public, anon, authenticated;

create function private.mail_clean(address text) returns text
language sql immutable set search_path = '' as $$
  select nullif(lower(trim(coalesce(address, ''))), '')
$$;

-- The code is tied to the person, so the same six digits of somebody else are worth nothing here.
create function private.mail_code_hash(person uuid, code text) returns text
language sql immutable set search_path = '' as $$
  select encode(extensions.digest(person::text || ':' || regexp_replace(coalesce(code, ''), '\D', '', 'g'), 'sha256'), 'hex')
$$;

-- Counts and answers whether there is room for n more today.
create function private.mail_spend(person uuid, what text, n integer, most integer) returns boolean
language plpgsql set search_path = '' as $$
declare
  today date := (now() at time zone 'Europe/Berlin')::date;
  now_used integer;
begin
  delete from private.mail_quota q where q.day < today - 7;
  insert into private.mail_quota as q (person_id, day, kind, used) values (person, today, what, n)
  on conflict (person_id, day, kind) do update set used = q.used + n
  returning q.used into now_used;
  if now_used > most then
    update private.mail_quota q set used = q.used - n where q.person_id = person and q.day = today and q.kind = what;
    return false;
  end if;
  return true;
end;
$$;

-- What the own device may know: the address, and whether a code is on its way.
create function public.mail_mine() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('address', m.address, 'pending', m.pending)
  from private.mail_addresses m where m.person_id = private.me()
$$;

-- True: confirmed. False: wrong code, or no code waiting any more (too old, or too many tries).
create function public.mail_confirm(code text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  who uuid := private.me();
  entry private.mail_addresses;
begin
  if who is null then raise exception 'unknown person'; end if;
  select * into entry from private.mail_addresses m where m.person_id = who for update;
  if not found or entry.code_hash is null or entry.code_expires_at < now() or entry.tries >= 5 then return false; end if;
  if entry.code_hash <> private.mail_code_hash(who, code) then
    update private.mail_addresses m set tries = m.tries + 1 where m.person_id = who;
    return false;
  end if;
  update private.mail_addresses m
  set address = m.pending, pending = null, code_hash = null, code_expires_at = null, tries = 0
  where m.person_id = who;
  return true;
end;
$$;

-- Removes the address, or only the one that waits for its code.
create function public.mail_delete(only_pending boolean default false) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if only_pending then
    delete from private.mail_addresses m where m.person_id = private.me() and m.address is null;
    update private.mail_addresses m set pending = null, code_hash = null, code_expires_at = null, tries = 0
    where m.person_id = private.me();
  else
    delete from private.mail_addresses m where m.person_id = private.me();
  end if;
end;
$$;

-- ---------- events ----------

-- Every year on day and month. `year` is the first year it happens (for a birthday the year of birth), if known.
-- `person` is whom it is about. Whether an event is over this year follows from the date alone (see event_next).
create table public.events (
  id uuid primary key default gen_random_uuid(),
  circle_id uuid not null references public.circles(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 60),
  day smallint not null,
  month smallint not null check (month between 1 and 12),
  year smallint check (year between 1900 and 2200),
  person_id uuid references public.persons(id) on delete cascade,
  created_at timestamptz not null default now(),
  announced_at timestamptz,
  check (day between 1 and case when month = 2 then 29 when month in (4, 6, 9, 11) then 30 else 31 end),
  check (not (month = 2 and day = 29 and year is not null and not (year % 4 = 0 and (year % 100 <> 0 or year % 400 = 0))))
);
create index events_circle_idx on public.events (circle_id);
create index events_person_idx on public.events (person_id);

alter table public.events enable row level security;
revoke all on public.events from public, anon, authenticated;
grant select on public.events to authenticated;
create policy events_select on public.events for select to authenticated
using (circle_id in (select private.my_circles()));

-- The day in a given year; 29 February falls on the 28th when there is none.
create function private.event_on(day integer, month integer, y integer) returns date
language sql immutable set search_path = '' as $$
  select make_date(y, month, least(day,
    extract(day from (make_date(y, month, 1) + interval '1 month - 1 day'))::integer))
$$;

-- The next time it happens, from `after` on (that day included). Before `year` it does not happen.
create function public.event_next(day integer, month integer, year integer, after date) returns date
language sql immutable set search_path = '' as $$
  select case when private.event_on(day, month, y) >= after then private.event_on(day, month, y)
              else private.event_on(day, month, y + 1) end
  from (select greatest(extract(year from after)::integer, coalesce(year, 0)) as y) s
$$;

-- New when `event` is null. The circle of an event stays as it is.
create function public.admin_event_save(event uuid, circle uuid, title text, day integer, month integer, year integer,
  person uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  wanted text := trim(regexp_replace(coalesce(title, ''), '\s+', ' ', 'g'));
  saved uuid;
begin
  perform private.require_circle(circle);
  if person is not null and not exists (select 1 from public.circle_members m where m.circle_id = circle and m.person_id = person) then
    raise exception 'unknown person';
  end if;
  if event is null then
    insert into public.events (circle_id, title, day, month, year, person_id)
    values (circle, wanted, day, month, year, person) returning id into saved;
  else
    update public.events e set title = wanted, day = admin_event_save.day, month = admin_event_save.month,
      year = admin_event_save.year, person_id = person
    where e.id = event and e.circle_id = circle returning e.id into saved;
    if saved is null then raise exception 'unknown event'; end if;
  end if;
  return saved;
end;
$$;

create function public.admin_event_delete(event uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  circle uuid;
begin
  select e.circle_id into circle from public.events e where e.id = event;
  perform private.require_circle(circle);
  delete from public.events e where e.id = event;
end;
$$;

-- Once per event. True: the mail function may now tell the circle.
create function public.admin_event_announce(event uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  circle uuid;
begin
  select e.circle_id into circle from public.events e where e.id = event;
  perform private.require_circle(circle);
  update public.events e set announced_at = now() where e.id = event and e.announced_at is null;
  return found;
end;
$$;

-- Which reminder went out for which occurrence, so that every one goes out once however often the clock calls.
create table private.mail_reminders (
  event_id uuid not null references public.events(id) on delete cascade,
  occurs date not null,
  stage integer not null check (stage in (21, 7)),
  sent_at timestamptz not null default now(),
  primary key (event_id, occurs, stage)
);
alter table private.mail_reminders enable row level security;
revoke all on private.mail_reminders from public, anon, authenticated;

-- ---------- for the mail function only (service role) ----------

-- Only a confirmed address, only of somebody in the circle, never of the person the event is about.
create function private.mail_circle_addresses(circle uuid, about uuid) returns setof text
language sql stable set search_path = '' as $$
  select distinct a.address
  from public.circle_members m
  join private.mail_addresses a on a.person_id = m.person_id
  where m.circle_id = circle and a.address is not null and m.person_id is distinct from about
$$;

-- A new code for the address the device typed in. Null when there were too many today.
create function public.mail_code_new(uid uuid, wanted text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  who uuid := (select d.person_id from public.devices d where d.user_id = uid);
  clean text := private.mail_clean(wanted);
  code text := lpad(((('x' || encode(extensions.gen_random_bytes(4), 'hex'))::bit(32)::bigint) % 1000000)::text, 6, '0');
begin
  if who is null then raise exception 'unknown person'; end if;
  if clean is null or clean !~ '^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$' or char_length(clean) > 254 then
    raise exception 'bad address';
  end if;
  if not private.mail_spend(who, 'code', 1, 5) then return null; end if;
  insert into private.mail_addresses as m (person_id, pending, code_hash, code_expires_at, tries)
  values (who, clean, private.mail_code_hash(who, code), now() + interval '15 minutes', 0)
  on conflict (person_id) do update set pending = excluded.pending, code_hash = excluded.code_hash,
    code_expires_at = excluded.code_expires_at, tries = 0;
  return code;
end;
$$;

-- Whether this admin may send this group link to n addresses now. Counts them.
create function public.admin_invite_mail_allow(code text, n integer) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  circle uuid;
begin
  perform private.require_admin();
  select l.circle_id into circle from private.join_links l
  where l.code_hash = private.hash_code(code) and l.closed_at is null and l.expires_at > now();
  if circle is null or circle not in (select private.my_circles()) then raise exception 'invalid link'; end if;
  if n is null or n not between 1 and 10 then raise exception 'bad count'; end if;
  return private.mail_spend(private.me(), 'invite', n, 20);
end;
$$;

create function public.mail_event_addresses(event uuid) returns setof text
language sql stable security definer set search_path = '' as $$
  select private.mail_circle_addresses(e.circle_id, e.person_id) from public.events e where e.id = event
$$;

-- The reminders due today (Berlin time), marked as sent. A day the clock missed is made up for two days long;
-- an event created on or after the day of a reminder skips it (its announcement went out just now).
create function public.mail_reminders_take() returns table (weeks integer, mail text)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  today date := (now() at time zone 'Europe/Berlin')::date;
begin
  delete from private.mail_reminders r where r.occurs < today - 400;
  return query
  with due as (
    select e.id, e.circle_id, e.person_id, n.occurs, s.stage
    from public.events e
    cross join lateral (select public.event_next(e.day, e.month, e.year, today) as occurs) n
    cross join (values (21), (7)) s(stage)
    where n.occurs - today between s.stage - 2 and s.stage
      and e.created_at < (n.occurs - s.stage)::timestamp at time zone 'Europe/Berlin'
  ), taken as (
    insert into private.mail_reminders (event_id, occurs, stage)
    select d.id, d.occurs, d.stage from due d
    on conflict do nothing
    returning event_id, stage
  )
  select t.stage / 7, a.address
  from taken t
  join public.events e on e.id = t.event_id
  cross join lateral private.mail_circle_addresses(e.circle_id, e.person_id) a(address);
end;
$$;

-- ---------- rights ----------
revoke all on function private.mail_clean(text), private.mail_code_hash(uuid, text), private.mail_spend(uuid, text, integer, integer),
  private.event_on(integer, integer, integer), private.mail_circle_addresses(uuid, uuid)
from public, anon, authenticated;
revoke all on function public.mail_mine(), public.mail_confirm(text), public.mail_delete(boolean),
  public.event_next(integer, integer, integer, date),
  public.admin_event_save(uuid, uuid, text, integer, integer, integer, uuid), public.admin_event_delete(uuid),
  public.admin_event_announce(uuid), public.admin_invite_mail_allow(text, integer),
  public.mail_code_new(uuid, text), public.mail_event_addresses(uuid), public.mail_reminders_take()
from public, anon, authenticated;
grant execute on function public.mail_mine(), public.mail_confirm(text), public.mail_delete(boolean),
  public.event_next(integer, integer, integer, date),
  public.admin_event_save(uuid, uuid, text, integer, integer, integer, uuid), public.admin_event_delete(uuid),
  public.admin_event_announce(uuid), public.admin_invite_mail_allow(text, integer)
to authenticated;
grant execute on function public.mail_code_new(uuid, text), public.mail_event_addresses(uuid), public.mail_reminders_take()
to service_role;
