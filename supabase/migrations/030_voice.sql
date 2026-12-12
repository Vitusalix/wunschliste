-- 030: voice messages in the chat of a list (023). A message may carry one recording besides its text; a message that
-- is only a recording has the text "🎤", so older app versions still show something.
-- The recording lies in the private bucket chat-audio as "<circle>/<list owner>/<author>/<file>". Whoever may read the
-- message hears it, nobody else: never the list owner, and nobody once the message is gone or they left the circle.
-- Authors may always reach their own files (to delete them). At most 3 MB (an iPhone may record AAC at 128 kbit/s) and
-- 2 minutes, audio only, 30 a day per device; the 31st upload of a day fails with 'too many voice messages'.
-- The database cannot delete stored files itself: the app deletes the file with its message, and once a day the mail
-- function removes files that no message points to any more (chat_audio_orphans). There is no translation for audio.

alter table public.messages
  add column audio_path text,
  add column audio_ms integer check (audio_ms between 1 and 120000),
  add constraint messages_audio_pair check ((audio_path is null) = (audio_ms is null));
create index messages_audio_idx on public.messages (audio_path) where audio_path is not null;

alter table private.report_quota drop constraint report_quota_kind_check;
alter table private.report_quota add constraint report_quota_kind_check
  check (kind in ('feedback', 'error', 'new_error', 'audio'));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('chat-audio', 'chat-audio', false, 3145728,
  array['audio/webm', 'audio/ogg', 'audio/mp4', 'audio/mpeg', 'audio/aac', 'audio/x-m4a'])
on conflict (id) do nothing;

-- A recording of a message lies in the author's folder of that very chat, and is really there.
create function private.audio_path_ok(path text, circle uuid, owner uuid, author uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select path is null or (
    path ~ ('^' || circle || '/' || owner || '/' || author || '/[A-Za-z0-9-]{1,64}\.(webm|ogg|m4a|mp4|aac|mp3)$')
    and exists (select 1 from storage.objects o where o.bucket_id = 'chat-audio' and o.name = path))
$$;

-- Hear a file: its author, or whoever may read a message that carries it.
create function private.hears_audio(name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((storage.foldername(name))[3] = private.me()::text, false)
    or exists (select 1 from public.messages m where m.audio_path = name and private.sees_gift(m.list_owner_id, m.circle_id))
$$;

-- Upload: only into chat-audio, into one's own folder of a chat one may write in, 30 a day per device.
-- The bucket is checked here first, so uploads into other buckets never count.
create function private.audio_upload_ok(bucket text, name text) returns boolean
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

drop policy messages_insert on public.messages;
create policy messages_insert on public.messages for insert to authenticated
with check (
  author_id = (select private.me())
  and private.sees_gift(list_owner_id, circle_id)
  and private.message_refs_ok(list_owner_id, circle_id, reply_to, wish_id)
  and private.audio_path_ok(audio_path, circle_id, list_owner_id, author_id)
);

create policy chat_audio_select on storage.objects for select to authenticated
using (bucket_id = 'chat-audio' and private.hears_audio(name));

create policy chat_audio_insert on storage.objects for insert to authenticated
with check (private.audio_upload_ok(bucket_id, name));

create policy chat_audio_delete on storage.objects for delete to authenticated
using (bucket_id = 'chat-audio' and (storage.foldername(name))[3] = (select private.me())::text);

-- Server only, once a day: files no message points to any more. A day old, so an upload right before its message is safe.
create function public.chat_audio_orphans() returns setof text
language sql stable security definer set search_path = '' as $$
  select o.name from storage.objects o
  where o.bucket_id = 'chat-audio' and o.created_at < now() - interval '1 day'
    and not exists (select 1 from public.messages m where m.audio_path = o.name)
  order by o.name
  limit 500
$$;

revoke all on function private.audio_path_ok(text, uuid, uuid, uuid), private.hears_audio(text),
  private.audio_upload_ok(text, text), public.chat_audio_orphans() from public, anon, authenticated;
grant execute on function private.audio_path_ok(text, uuid, uuid, uuid), private.hears_audio(text),
  private.audio_upload_ok(text, text) to authenticated;
grant execute on function public.chat_audio_orphans() to service_role;
