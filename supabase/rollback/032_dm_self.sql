-- Rollback of 032_dm_self.sql: back to the chat of two from 031 (nobody writes to themselves).
-- The test messages of admins go with it (they could not stand next to the rule of 031); their recordings
-- become leftovers that the daily clean-up removes.

delete from public.direct_messages where author_id = to_id;
alter table public.direct_messages add constraint direct_messages_two_people check (author_id <> to_id);

drop policy direct_messages_insert on public.direct_messages;
create policy direct_messages_insert on public.direct_messages for insert to authenticated
with check (
  author_id = (select private.me())
  and private.shares_circle(to_id)
  and private.dm_reply_ok(author_id, to_id, reply_to)
  and private.dm_audio_ok(audio_path, author_id, to_id)
);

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
