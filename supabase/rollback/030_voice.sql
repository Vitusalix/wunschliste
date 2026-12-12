-- Way back from 030_voice.sql. Stored recordings stay in the bucket (the database may not delete files); remove them
-- with the Storage API first if the bucket should go as well.
drop policy if exists chat_audio_select on storage.objects;
drop policy if exists chat_audio_insert on storage.objects;
drop policy if exists chat_audio_delete on storage.objects;
drop policy messages_insert on public.messages;
create policy messages_insert on public.messages for insert to authenticated
with check (
  author_id = (select private.me())
  and private.sees_gift(list_owner_id, circle_id)
  and private.message_refs_ok(list_owner_id, circle_id, reply_to, wish_id)
);
drop function if exists public.chat_audio_orphans();
drop function if exists private.audio_upload_ok(text, text);
drop function if exists private.hears_audio(text);
drop function if exists private.audio_path_ok(text, uuid, uuid, uuid);
delete from private.report_quota where kind = 'audio';
alter table private.report_quota drop constraint report_quota_kind_check;
alter table private.report_quota add constraint report_quota_kind_check check (kind in ('feedback', 'error', 'new_error'));
alter table public.messages drop constraint if exists messages_audio_pair;
drop index if exists public.messages_audio_idx;
alter table public.messages drop column if exists audio_ms, drop column if exists audio_path;
