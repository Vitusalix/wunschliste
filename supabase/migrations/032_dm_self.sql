-- 032: a test chat with oneself, for admins only (Vitus, 31.12.2026). An admin may try the chat of two (031) in the real
-- app without disturbing anybody: messages and recordings to oneself. Nobody else reads them (031 already lets only
-- author and recipient read). Everyone who is not an admin still cannot write to themselves.
-- Whoever is no admin any more keeps reading the test chat and may delete in it, but cannot add to it.
-- A recording of the test chat lies in "dm/<me>/<me>/<file>"; the daily limit of 30 counts it too.

alter table public.direct_messages drop constraint direct_messages_two_people;

-- private.shares_circle(me) is true for anyone in a circle, so writing to oneself needs its own rule.
drop policy direct_messages_insert on public.direct_messages;
create policy direct_messages_insert on public.direct_messages for insert to authenticated
with check (
  author_id = (select private.me())
  and ((to_id <> author_id and private.shares_circle(to_id))
    or (to_id = author_id and private.is_admin()))
  and private.dm_reply_ok(author_id, to_id, reply_to)
  and private.dm_audio_ok(audio_path, author_id, to_id)
);

-- Upload: as in 031, plus the own test folder "dm/<me>/<me>/" for admins.
create or replace function private.audio_upload_ok(bucket text, name text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  f text[] := storage.foldername(name);
  uuid_re constant text := '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
begin
  if bucket is distinct from 'chat-audio' or private.me() is null then return false; end if;
  if coalesce(cardinality(f), 0) <> 3 or f[3] <> private.me()::text or f[2] !~ uuid_re then return false; end if;
  if f[1] = 'dm' then
    if f[2] = private.me()::text then
      if not private.is_admin() then return false; end if;
    elsif not private.shares_circle(f[2]::uuid) then return false;
    end if;
  else
    if f[1] !~ uuid_re then return false; end if;
    if not private.sees_gift(f[2]::uuid, f[1]::uuid) then return false; end if;
  end if;
  if not private.report_spend('audio', 30) then raise exception 'too many voice messages'; end if;
  return true;
end;
$$;
-- create or replace keeps the grant of 030 (audio_upload_ok: authenticated)
