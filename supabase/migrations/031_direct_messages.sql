-- 031: chats between two people (Vitus, 12.12.2026). Besides the chat about a list (023), two people who share a circle
-- may write to each other. Only the two of them read it: nobody else, no admin, no caretaker.
-- Writing needs a shared circle right now. Without one the chat stays readable for both, but nobody can add to it.
-- Authors may always delete their own messages; messages are never edited (a late translation once, like 018).
-- A recording lies in the bucket chat-audio (030) as "dm/<to>/<author>/<file>"; the daily limit of 30 counts both chats.
-- Not in realtime: a new or deleted message pulses the devices of both people.

create table public.direct_messages (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references public.persons(id) on delete cascade,
  to_id uuid not null references public.persons(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 2000),
  reply_to uuid references public.direct_messages(id) on delete set null,
  audio_path text,
  audio_ms integer check (audio_ms between 1 and 120000),
  tr jsonb check (private.tr_ok(tr)),
  created_at timestamptz not null default now(),
  pushed_at timestamptz,
  constraint direct_messages_two_people check (author_id <> to_id),
  constraint direct_messages_audio_pair check ((audio_path is null) = (audio_ms is null))
);
create index direct_messages_author_idx on public.direct_messages (author_id, created_at);
create index direct_messages_to_idx on public.direct_messages (to_id, created_at);
create index direct_messages_reply_idx on public.direct_messages (reply_to);
create index direct_messages_audio_idx on public.direct_messages (audio_path) where audio_path is not null;

alter table public.direct_messages enable row level security;
revoke all on public.direct_messages from public, anon, authenticated;
grant select, delete on public.direct_messages to authenticated;
-- no id, created_at or pushed_at from devices: the push checks the age of a message and sends it once
grant insert (author_id, to_id, body, reply_to, audio_path, audio_ms, tr) on public.direct_messages to authenticated;

-- A reply only within the same two people. Security definer: a policy on this table must not read it itself.
create function private.dm_reply_ok(author uuid, to_id uuid, reply uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select reply is null or exists (
    select 1 from public.direct_messages r
    where r.id = reply and ((r.author_id = author and r.to_id = dm_reply_ok.to_id)
                         or (r.author_id = dm_reply_ok.to_id and r.to_id = author)))
$$;

-- A recording of a direct message lies in the author's folder for that very person, and is really there.
create function private.dm_audio_ok(path text, author uuid, to_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select path is null or (
    path ~ ('^dm/' || to_id || '/' || author || '/[A-Za-z0-9-]{1,64}\.(webm|ogg|m4a|mp4|aac|mp3)$')
    and exists (select 1 from storage.objects o where o.bucket_id = 'chat-audio' and o.name = path))
$$;

create policy direct_messages_select on public.direct_messages for select to authenticated
using ((select private.me()) in (author_id, to_id));

create policy direct_messages_insert on public.direct_messages for insert to authenticated
with check (
  author_id = (select private.me())
  and private.shares_circle(to_id)
  and private.dm_reply_ok(author_id, to_id, reply_to)
  and private.dm_audio_ok(audio_path, author_id, to_id)
);

create policy direct_messages_delete on public.direct_messages for delete to authenticated
using (author_id = (select private.me()));

-- A late translation, once, from the author (the chat may have gone quiet; reading it is still theirs).
create function public.dm_set_tr(message uuid, tr jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.direct_messages d set tr = dm_set_tr.tr
  where d.id = message and d.tr is null and d.author_id = private.me();
end;
$$;

-- Pulses: only the two people of the chat.
create function private.pulse_direct_messages() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  row_ public.direct_messages;
begin
  if tg_op = 'DELETE' then row_ := old; else row_ := new; end if;
  perform private.pulse(array[]::uuid[], row_.author_id);
  perform private.pulse(array[]::uuid[], row_.to_id);
  return null;
end;
$$;
create trigger direct_messages_pulse after insert or delete on public.direct_messages
for each row execute function private.pulse_direct_messages();

-- ---------- recordings: hear, upload, leftovers now know both chats ----------
create or replace function private.hears_audio(name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((storage.foldername(name))[3] = private.me()::text, false)
    or exists (select 1 from public.messages m where m.audio_path = name and private.sees_gift(m.list_owner_id, m.circle_id))
    or exists (select 1 from public.direct_messages d where d.audio_path = name and private.me() in (d.author_id, d.to_id))
$$;

-- Upload: only into chat-audio, into one's own folder of a chat one may write in, 30 a day per device (both chats).
create or replace function private.audio_upload_ok(bucket text, name text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  f text[] := storage.foldername(name);
  uuid_re constant text := '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
begin
  if bucket is distinct from 'chat-audio' or private.me() is null then return false; end if;
  if coalesce(cardinality(f), 0) <> 3 or f[3] <> private.me()::text or f[2] !~ uuid_re then return false; end if;
  if f[1] = 'dm' then
    if f[2] = private.me()::text then return false; end if;
    if not private.shares_circle(f[2]::uuid) then return false; end if;
  else
    if f[1] !~ uuid_re then return false; end if;
    if not private.sees_gift(f[2]::uuid, f[1]::uuid) then return false; end if;
  end if;
  if not private.report_spend('audio', 30) then raise exception 'too many voice messages'; end if;
  return true;
end;
$$;

create or replace function public.chat_audio_orphans() returns setof text
language sql stable security definer set search_path = '' as $$
  select o.name from storage.objects o
  where o.bucket_id = 'chat-audio' and o.created_at < now() - interval '1 day'
    and not exists (select 1 from public.messages m where m.audio_path = o.name)
    and not exists (select 1 from public.direct_messages d where d.audio_path = o.name)
  order by o.name
  limit 500
$$;

revoke all on function private.dm_reply_ok(uuid, uuid, uuid), private.dm_audio_ok(text, uuid, uuid),
  private.pulse_direct_messages(), public.dm_set_tr(uuid, jsonb) from public, anon, authenticated;
grant execute on function private.dm_reply_ok(uuid, uuid, uuid), private.dm_audio_ok(text, uuid, uuid),
  public.dm_set_tr(uuid, jsonb) to authenticated;
-- create or replace keeps the grants of 030 (hears_audio, audio_upload_ok: authenticated; chat_audio_orphans: service_role)
