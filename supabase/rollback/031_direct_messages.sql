-- Way back from 031_direct_messages.sql. All direct messages are lost. Their recordings stay in the bucket (the database
-- may not delete files); the daily clean-up removes them as leftovers.
drop table if exists public.direct_messages;
drop function if exists public.dm_set_tr(uuid, jsonb);
drop function if exists private.pulse_direct_messages();
drop function if exists private.dm_audio_ok(text, uuid, uuid);
drop function if exists private.dm_reply_ok(uuid, uuid, uuid);

-- the recording rules of 030 again
create or replace function private.hears_audio(name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((storage.foldername(name))[3] = private.me()::text, false)
    or exists (select 1 from public.messages m where m.audio_path = name and private.sees_gift(m.list_owner_id, m.circle_id))
$$;

create or replace function private.audio_upload_ok(bucket text, name text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  f text[] := storage.foldername(name);
  uuid_re constant text := '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
begin
  if bucket is distinct from 'chat-audio' or private.me() is null then return false; end if;
  if coalesce(cardinality(f), 0) <> 3 or f[3] <> private.me()::text or f[1] !~ uuid_re or f[2] !~ uuid_re then
    return false;
  end if;
  if not private.sees_gift(f[2]::uuid, f[1]::uuid) then return false; end if;
  if not private.report_spend('audio', 30) then raise exception 'too many voice messages'; end if;
  return true;
end;
$$;

create or replace function public.chat_audio_orphans() returns setof text
language sql stable security definer set search_path = '' as $$
  select o.name from storage.objects o
  where o.bucket_id = 'chat-audio' and o.created_at < now() - interval '1 day'
    and not exists (select 1 from public.messages m where m.audio_path = o.name)
  order by o.name
  limit 500
$$;
