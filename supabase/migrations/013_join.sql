-- One invitation link for a whole circle. Whoever opens it types a name and waits; an admin of that circle says who
-- it is. Until then nobody new exists: a request is no person and no device, private.me() stays empty for it, and so
-- every access rule of 002 keeps turning it away. An approval is needed because a second account of the same human
-- would count as a giver and see the reservations on their own list.
-- All codes are made on the devices. This database only gets their fingerprints (see private.hash_code), and because
-- a device can send the same fingerprint again, nothing is lost when an answer does not arrive.

-- For nobody to read, everything goes through the functions below.
create table private.join_links (
  id uuid primary key default gen_random_uuid(),
  circle_id uuid not null references public.circles(id) on delete cascade,
  code_hash text not null unique check (code_hash ~ '^[0-9a-f]{64}$'),
  expires_at timestamptz not null default now() + interval '7 days',
  closed_at timestamptz,
  used integer not null default 0 -- how many people were let in
);
create unique index join_links_open on private.join_links (circle_id) where closed_at is null;

create table private.join_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade, -- one per device
  link_id uuid not null references private.join_links(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 40),
  asked_at timestamptz not null default now(),
  declined boolean not null default false,
  -- set when accepted; the device then fetches its personal code and the request is gone
  person_id uuid unique references public.persons(id) on delete cascade,
  check (not (declined and person_id is not null))
);
create index join_requests_link_idx on private.join_requests (link_id);

alter table private.join_links enable row level security;
alter table private.join_requests enable row level security;
revoke all on private.join_links, private.join_requests from public, anon, authenticated;

-- The admins of a circle hear that something happened (same hint as in 010).
create function private.pulse_admins(circle uuid) returns void
language sql set search_path = '' as $$
  with due as (
    select p.id
    from public.pulses p
    join public.circle_members m on m.person_id = p.person_id
    join public.persons a on a.id = m.person_id
    where m.circle_id = circle and a.is_admin
    order by p.id
    for update of p skip locked
  )
  update public.pulses p set changed_at = clock_timestamp() from due where due.id = p.id
$$;

-- Nobody may become a person that somebody already is, or that somebody has a working link for.
create function private.person_is_free(person uuid) returns boolean
language sql set search_path = '' as $$
  select not exists (select 1 from public.devices d where d.person_id = person)
     and not exists (select 1 from public.invites i where i.person_id = person and i.revoked_at is null)
$$;

-- A request counts until it is answered, and not if its device has come in with a personal link in the meantime.
create function private.is_waiting(r private.join_requests) returns boolean
language sql stable set search_path = '' as $$
  select not r.declined and r.person_id is null
     and not exists (select 1 from public.devices d where d.user_id = r.user_id)
$$;

-- ---------- for the new person ----------

-- Same answer for a link that is wrong, expired, switched off or used up.
create function public.join_ask(code text, name text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  wanted text := trim(regexp_replace(coalesce(name, ''), '\s+', ' ', 'g'));
  link record;
  mine record;
begin
  if uid is null then raise exception 'not signed in'; end if;
  if private.me() is not null then raise exception 'already here'; end if;
  if char_length(wanted) not between 1 and 40 then raise exception 'bad name'; end if;
  select l.id, l.circle_id, l.used into link from private.join_links l
  where l.code_hash = private.hash_code(code) and l.closed_at is null and l.expires_at > now()
  for update; -- so that counting below is exact
  if not found then raise exception 'invalid link'; end if;

  select r.link_id, r.declined, r.person_id into mine from private.join_requests r where r.user_id = uid;
  if found then
    if mine.person_id is not null then return 'accepted'; end if;
    if mine.link_id = link.id then return case when mine.declined then 'declined' else 'waiting' end; end if;
    delete from private.join_requests r where r.user_id = uid and r.person_id is null; -- another link, a new request
  end if;
  if link.used + (select count(*) from private.join_requests r where r.link_id = link.id and private.is_waiting(r)) >= 10 then
    raise exception 'invalid link';
  end if;
  insert into private.join_requests (user_id, link_id, name) values (uid, link.id, wanted);
  perform private.pulse_admins(link.circle_id);
  return 'waiting';
end;
$$;

-- none, waiting, accepted, declined, or here (this device already is a person)
create function public.join_status() returns text
language sql stable security definer set search_path = '' as $$
  select case
    when private.me() is not null then 'here'
    else coalesce((
      select case when r.person_id is not null then 'accepted' when r.declined then 'declined' else 'waiting' end
      from private.join_requests r where r.user_id = auth.uid()), 'none')
  end
$$;

-- To correct the name. Not after an answer: a declined device would otherwise simply ask again.
create function public.join_cancel() returns void
language plpgsql security definer set search_path = '' as $$
declare
  circle uuid;
begin
  delete from private.join_requests r using private.join_links l
  where r.user_id = auth.uid() and r.person_id is null and not r.declined and l.id = r.link_id
  returning l.circle_id into circle;
  if found then perform private.pulse_admins(circle); end if;
end;
$$;

-- After the approval: this device becomes the person, with the fingerprint of the code it has made and kept.
-- Asking again with the same fingerprint gives the same answer. False: somebody else is this person by now.
create function public.join_finish(hash text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  who uuid;
  circle uuid;
  invite uuid;
begin
  if uid is null then raise exception 'not signed in'; end if;
  if hash !~ '^[0-9a-f]{64}$' or hash is null then raise exception 'bad code'; end if;
  if private.me() is not null then
    if exists (select 1 from public.devices d join public.invites i on i.id = d.invite_id
        where d.user_id = uid and i.code_hash = hash and i.revoked_at is null) then
      return true;
    end if;
    raise exception 'already here';
  end if;
  -- The person first, then the request: the same order as when a person is removed.
  select r.person_id into who from private.join_requests r where r.user_id = uid;
  perform 1 from public.persons p where p.id = who for update;
  delete from private.join_requests r using private.join_links l
  where r.user_id = uid and r.person_id = who and l.id = r.link_id
  returning l.circle_id into circle;
  if not found then raise exception 'not accepted'; end if;
  perform private.pulse_admins(circle);
  if not private.person_is_free(who) then return false; end if;
  insert into public.invites (person_id, code_hash) values (who, hash) returning id into invite;
  insert into public.devices (user_id, person_id, invite_id) values (uid, who, invite);
  return true;
end;
$$;

-- ---------- for the admins of the circle ----------

create function private.require_circle(circle uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_admin();
  if circle is null or circle not in (select private.my_circles()) then raise exception 'unknown circle'; end if;
end;
$$;

-- A new link switches the old one off. People who are already waiting keep waiting.
create function public.admin_join_open(circle uuid, hash text) returns timestamptz
language plpgsql security definer set search_path = '' as $$
declare
  expires timestamptz;
begin
  perform private.require_circle(circle);
  perform 1 from public.circles c where c.id = circle for update; -- two links at the same time: one after the other
  select l.expires_at into expires from private.join_links l
  where l.circle_id = circle and l.code_hash = hash and l.closed_at is null;
  if found then return expires; end if;
  update private.join_links l set closed_at = now() where l.circle_id = circle and l.closed_at is null;
  -- what nobody needs any more
  delete from private.join_links l where l.circle_id = circle and l.closed_at < now() - interval '30 days'
    and not exists (select 1 from private.join_requests r
      where r.link_id = l.id and (r.person_id is not null or private.is_waiting(r)));
  insert into private.join_links (circle_id, code_hash) values (circle, hash) returning expires_at into expires;
  return expires;
end;
$$;

create function public.admin_join_close(circle uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_circle(circle);
  update private.join_links l set closed_at = now() where l.circle_id = circle and l.closed_at is null;
end;
$$;

-- Links that work (never a code) and everybody who is waiting, or accepted and has not fetched the code yet.
create function public.admin_join_list() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_admin();
  return jsonb_build_object(
    'links', coalesce((
      select jsonb_agg(jsonb_build_object('circle', l.circle_id, 'expires_at', l.expires_at, 'used', l.used) order by l.expires_at)
      from private.join_links l
      where l.circle_id in (select private.my_circles()) and l.closed_at is null and l.expires_at > now()), '[]'),
    'requests', coalesce((
      select jsonb_agg(jsonb_build_object('id', r.id, 'name', r.name, 'asked_at', r.asked_at, 'circle', l.circle_id,
        'person', r.person_id) order by r.asked_at, r.id)
      from private.join_requests r join private.join_links l on l.id = r.link_id
      where l.circle_id in (select private.my_circles()) and (r.person_id is not null or private.is_waiting(r))), '[]'));
end;
$$;

-- person: one of the circle who is not signed in yet, or null for a new person with the typed name.
create function public.admin_join_accept(request uuid, person uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  link record;
  asked record;
  who uuid := person;
begin
  perform private.require_admin();
  -- The link first: two admins, or two taps, answer one after the other.
  select l.id, l.circle_id into link from private.join_links l
  where l.id = (select r.link_id from private.join_requests r where r.id = request)
    and l.circle_id in (select private.my_circles())
  for update;
  if not found then raise exception 'unknown request'; end if;
  select r.name, r.declined, r.person_id, private.is_waiting(r) as waiting into asked
  from private.join_requests r where r.id = request for update;
  if not found then raise exception 'unknown request'; end if;
  if asked.person_id is not null and (person is null or person = asked.person_id) then return asked.person_id; end if;
  if asked.declined or asked.person_id is not null then raise exception 'already answered'; end if;
  if not asked.waiting then raise exception 'unknown request'; end if;

  if who is null then
    insert into public.persons (display_name) values (asked.name) returning id into who;
    insert into public.circle_members (circle_id, person_id) values (link.circle_id, who);
  else
    -- The lock also holds back a personal link that is being made for the same person right now.
    perform 1 from public.persons p join public.circle_members m on m.person_id = p.id
    where p.id = who and m.circle_id = link.circle_id and not p.is_admin
    for update of p;
    if not found or not private.person_is_free(who)
      or exists (select 1 from private.join_requests r where r.person_id = who) then
      raise exception 'person taken';
    end if;
  end if;
  update private.join_requests r set person_id = who where r.id = request;
  update private.join_links l set used = used + 1 where l.id = link.id;
  return who;
end;
$$;

create function public.admin_join_decline(request uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  asked record;
begin
  perform private.require_admin();
  perform 1 from private.join_links l
  where l.id = (select r.link_id from private.join_requests r where r.id = request)
    and l.circle_id in (select private.my_circles())
  for update;
  if not found then raise exception 'unknown request'; end if;
  select r.person_id into asked from private.join_requests r where r.id = request for update;
  if not found then raise exception 'unknown request'; end if;
  if asked.person_id is not null then raise exception 'already answered'; end if;
  update private.join_requests r set declined = true where r.id = request;
end;
$$;

-- Only signed-in devices may call the public functions; the helpers stay internal.
revoke all on function private.pulse_admins(uuid), private.person_is_free(uuid), private.require_circle(uuid),
  private.is_waiting(private.join_requests)
from public, anon, authenticated;
revoke all on function public.join_ask(text, text), public.join_status(), public.join_cancel(), public.join_finish(text),
  public.admin_join_open(uuid, text), public.admin_join_close(uuid), public.admin_join_list(),
  public.admin_join_accept(uuid, uuid), public.admin_join_decline(uuid)
from public, anon;
grant execute on function public.join_ask(text, text), public.join_status(), public.join_cancel(), public.join_finish(text),
  public.admin_join_open(uuid, text), public.admin_join_close(uuid), public.admin_join_list(),
  public.admin_join_accept(uuid, uuid), public.admin_join_decline(uuid)
to authenticated;
