-- Tests for 031_direct_messages.sql: who may write and read a chat of two, replies, recordings, pulses, translation,
-- deleting, leftovers, and what happens once the two no longer share a circle.
-- Run the whole file as one statement. It always ends with an error "RESULT x/y passed ..." on purpose,
-- so every test row, table and function in here is rolled back.
-- Cast: Anna, Ben and Carl share circle F, Hugo is in circle G only, uX is signed in without a device.
do $$
declare
  uA uuid := gen_random_uuid(); uB uuid := gen_random_uuid(); uC uuid := gen_random_uuid(); uH uuid := gen_random_uuid();
  uX uuid := gen_random_uuid();
  pA uuid; pB uuid; pC uuid; pH uuid; cF uuid; cG uuid; m1 uuid; m2 uuid; m3 uuid;
  everyone uuid[]; before timestamptz;
  f1 text; f2 text;
  n int; k int; s1 text;
begin
  -- ---------- tools, rolled back with everything else ----------
  create table private.test_result (what text, ok boolean);
  grant select, insert on private.test_result to authenticated;
  create function private.test_check(passed boolean, label text) returns void
  language sql set search_path = '' as $f$ insert into private.test_result values (label, coalesce(passed, false)) $f$;
  create function private.test_as(u uuid) returns void
  language sql set search_path = '' as $f$
    select set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true)
  $f$;
  create function private.test_try(what text) returns text
  language plpgsql set search_path = '' as $f$
  declare answer text;
  begin
    execute 'select (' || what || ')::text' into answer;
    return coalesce(answer, 'null');
  exception when others then return '!' || sqlerrm;
  end;
  $f$;
  create function private.test_do(what text) returns text
  language plpgsql set search_path = '' as $f$
  begin
    execute what;
    return 'ok';
  exception when others then return '!' || sqlerrm;
  end;
  $f$;
  grant execute on function private.test_check(boolean, text), private.test_as(uuid), private.test_try(text),
    private.test_do(text) to authenticated;

  -- ---------- setup (as owner) ----------
  insert into auth.users (id, aud, role, is_anonymous, created_at, updated_at)
  select u, 'authenticated', 'authenticated', true, now(), now() from unnest(array[uA, uB, uC, uH, uX]) u;
  insert into public.circles (name) values ('F') returning id into cF;
  insert into public.circles (name) values ('G') returning id into cG;
  insert into public.persons (display_name) values ('Anna') returning id into pA;
  insert into public.persons (display_name) values ('Ben') returning id into pB;
  insert into public.persons (display_name) values ('Carl') returning id into pC;
  insert into public.persons (display_name) values ('Hugo') returning id into pH;
  insert into public.circle_members values (cF, pA), (cF, pB), (cF, pC), (cG, pH);
  insert into public.devices (user_id, person_id) values (uA, pA), (uB, pB), (uC, pC), (uH, pH);
  everyone := array[pA, pB, pC, pH];
  f1 := 'dm/' || pA || '/' || pB || '/one.webm';
  f2 := 'dm/' || pA || '/' || pB || '/two.m4a';

  -- ---------- rights ----------
  perform private.test_check(not has_table_privilege('anon', 'public.direct_messages', 'SELECT')
    and not has_table_privilege('anon', 'public.direct_messages', 'INSERT'), 'anon may read or write');
  perform private.test_check(not has_table_privilege('authenticated', 'public.direct_messages', 'UPDATE'), 'devices may edit');
  perform private.test_check(not has_column_privilege('authenticated', 'public.direct_messages', 'pushed_at', 'INSERT')
    and not has_column_privilege('authenticated', 'public.direct_messages', 'created_at', 'INSERT')
    and not has_column_privilege('authenticated', 'public.direct_messages', 'id', 'INSERT'),
    'devices may set id, time or push stamp');
  perform private.test_check(not has_function_privilege('anon', 'public.dm_set_tr(uuid, jsonb)', 'EXECUTE')
    and has_function_privilege('authenticated', 'public.dm_set_tr(uuid, jsonb)', 'EXECUTE'), 'translation rights wrong');
  perform private.test_check(not exists (select 1 from pg_publication_tables t where t.tablename = 'direct_messages'),
    'direct messages are in realtime');

  -- ---------- writing ----------
  update public.pulses set changed_at = now() - interval '1 hour' where person_id = any (everyone);
  before := now() - interval '1 minute';
  set local role authenticated;
  perform private.test_as(uB);
  perform private.test_check(private.test_do(format('insert into public.direct_messages (author_id, to_id, body) values (%L, %L, %L)',
    pA, pB, 'als Anna')) like '!%', 'Ben writes as Anna');
  perform private.test_check(private.test_do(format('insert into public.direct_messages (author_id, to_id, body) values (%L, %L, %L)',
    pB, pH, 'Hallo Hugo')) like '!%', 'Ben writes to Hugo without a shared circle');
  perform private.test_check(private.test_do(format('insert into public.direct_messages (author_id, to_id, body) values (%L, %L, %L)',
    pB, pB, 'an mich')) like '!%', 'Ben writes to himself');
  perform private.test_check(private.test_do(format(
    'insert into public.direct_messages (author_id, to_id, body, pushed_at) values (%L, %L, %L, now())', pB, pA, 'x')) like '!%',
    'Ben marks his message as pushed');
  perform private.test_check(private.test_do(format(
    'insert into public.direct_messages (author_id, to_id, body, created_at) values (%L, %L, %L, now() - interval ''1 day'')',
    pB, pA, 'x')) like '!%', 'Ben dates his message back');
  perform private.test_check(private.test_do(format('insert into public.direct_messages (author_id, to_id, body) values (%L, %L, %L)',
    pB, pA, '')) like '!%', 'an empty message');
  perform private.test_as(uX);
  perform private.test_check(private.test_do(format('insert into public.direct_messages (author_id, to_id, body) values (%L, %L, %L)',
    uX, pA, 'fremd')) like '!%', 'a stranger without a device writes');
  reset role;
  select count(*) into n from public.pulses p where p.person_id = any (everyone) and p.changed_at > before;
  perform private.test_check(n = 0, 'pulses after refusals: ' || n);
  set local role authenticated;
  perform private.test_as(uB);
  perform private.test_check(private.test_do(format('insert into public.direct_messages (author_id, to_id, body) values (%L, %L, %L)',
    pB, pA, 'Hallo Anna')) = 'ok', 'Ben cannot write to Anna');
  reset role;
  select count(*) into n from public.pulses p where p.person_id = any (everyone) and p.changed_at > before;
  select count(*) into k from public.pulses p where p.person_id in (pA, pB) and p.changed_at > before;
  perform private.test_check(n = 2 and k = 2, 'a message pulses others than the two: ' || n || '/' || k);
  select d.id into m1 from public.direct_messages d where d.body = 'Hallo Anna';

  -- ---------- reading ----------
  set local role authenticated;
  perform private.test_as(uA);
  perform private.test_check(private.test_try('(select count(*) from public.direct_messages)') = '1', 'Anna cannot read it');
  perform private.test_as(uB);
  perform private.test_check(private.test_try('(select count(*) from public.direct_messages)') = '1', 'Ben cannot read it');
  perform private.test_as(uC);
  perform private.test_check(private.test_try('(select count(*) from public.direct_messages)') = '0', 'Carl reads it');
  perform private.test_as(uH);
  perform private.test_check(private.test_try('(select count(*) from public.direct_messages)') = '0', 'Hugo reads it');
  perform private.test_as(uX);
  perform private.test_check(private.test_try('(select count(*) from public.direct_messages)') = '0', 'a stranger reads it');

  -- ---------- replies ----------
  perform private.test_as(uA);
  perform private.test_check(private.test_do(format(
    'insert into public.direct_messages (author_id, to_id, body, reply_to) values (%L, %L, %L, %L)', pA, pB, 'Hallo Ben', m1)) = 'ok',
    'Anna cannot answer Ben');
  perform private.test_as(uC);
  perform private.test_check(private.test_do(format(
    'insert into public.direct_messages (author_id, to_id, body, reply_to) values (%L, %L, %L, %L)', pC, pA, 'Ich auch', m1)) like '!%',
    'Carl replies to a message of another chat');
  perform private.test_check(private.test_do(format('insert into public.direct_messages (author_id, to_id, body) values (%L, %L, %L)',
    pC, pA, 'Hallo Anna, hier Carl')) = 'ok', 'Carl cannot write to Anna');
  reset role;
  select d.id into m3 from public.direct_messages d where d.author_id = pC;

  -- ---------- recordings ----------
  set local role authenticated;
  perform private.test_as(uB);
  perform private.test_check(private.test_do(format('insert into storage.objects (bucket_id, name) values (%L, %L)', 'chat-audio', f1))
    = 'ok', 'Ben cannot upload a recording for Anna');
  perform private.test_check(private.test_do(format('insert into storage.objects (bucket_id, name) values (%L, %L)',
    'chat-audio', 'dm/' || pH || '/' || pB || '/x.webm')) like '!%', 'Ben uploads for Hugo without a shared circle');
  perform private.test_check(private.test_do(format('insert into storage.objects (bucket_id, name) values (%L, %L)',
    'chat-audio', 'dm/' || pB || '/' || pB || '/x.webm')) like '!%', 'Ben uploads for himself');
  perform private.test_check(private.test_do(format('insert into storage.objects (bucket_id, name) values (%L, %L)',
    'chat-audio', 'dm/' || pA || '/' || pC || '/x.webm')) like '!%', 'Ben uploads into Carl''s folder');
  perform private.test_check(private.test_do(format('insert into storage.objects (bucket_id, name) values (%L, %L)',
    'chat-audio', 'dm/anna/' || pB || '/x.webm')) like '!%', 'Ben uploads for a made-up name');
  perform private.test_check(private.test_do(format('insert into storage.objects (bucket_id, name) values (%L, %L)',
    'chat-audio', 'xx/' || pA || '/' || pB || '/x.webm')) like '!%', 'Ben uploads under another word than dm');
  perform private.test_check(private.test_do(format('insert into storage.objects (bucket_id, name) values (%L, %L)',
    'chat-audio', cF || '/' || pA || '/' || pB || '/group.webm')) = 'ok', 'the chat about a list lost its recordings');
  perform private.test_do(format('insert into storage.objects (bucket_id, name) values (%L, %L)', 'chat-audio', f2));
  perform private.test_check(private.test_do(format(
    'insert into public.direct_messages (author_id, to_id, body, audio_path, audio_ms) values (%L, %L, %L, %L, 4000)',
    pB, pA, '🎤', 'dm/' || pA || '/' || pB || '/missing.webm')) like '!%', 'a message with a recording that is not there');
  perform private.test_check(private.test_do(format(
    'insert into public.direct_messages (author_id, to_id, body, audio_path, audio_ms) values (%L, %L, %L, %L, 4000)',
    pB, pA, '🎤', cF || '/' || pA || '/' || pB || '/group.webm')) like '!%', 'a message with a recording of the list chat');
  perform private.test_check(private.test_do(format(
    'insert into public.direct_messages (author_id, to_id, body, audio_path) values (%L, %L, %L, %L)', pB, pA, '🎤', f1)) like '!%',
    'a recording without its length');
  perform private.test_as(uC);
  perform private.test_check(private.test_do(format(
    'insert into public.direct_messages (author_id, to_id, body, audio_path, audio_ms) values (%L, %L, %L, %L, 4000)',
    pC, pA, '🎤', f1)) like '!%', 'Carl sends Ben''s recording as his own');
  perform private.test_as(uB);
  perform private.test_check(private.test_do(format(
    'insert into public.direct_messages (author_id, to_id, body, audio_path, audio_ms) values (%L, %L, %L, %L, 4000)',
    pB, pA, '🎤', f1)) = 'ok', 'Ben cannot send his recording');
  reset role;
  select d.id into m2 from public.direct_messages d where d.audio_path = f1;

  set local role authenticated;
  perform private.test_as(uA);
  perform private.test_check(private.test_try(format('(select count(*) from storage.objects where name like %L)', 'dm/%')) = '1',
    'Anna cannot hear the one sent recording (or hears more)');
  perform private.test_as(uB);
  perform private.test_check(private.test_try(format('(select count(*) from storage.objects where name like %L)', 'dm/%')) = '2',
    'Ben cannot reach his files');
  perform private.test_as(uC);
  perform private.test_check(private.test_try(format('(select count(*) from storage.objects where name like %L)', 'dm/%')) = '0',
    'Carl hears a recording of Ben and Anna');
  perform private.test_as(uH);
  perform private.test_check(private.test_try(format('(select count(*) from storage.objects where name like %L)', 'dm/%')) = '0',
    'Hugo hears a recording of Ben and Anna');
  reset role;

  update private.report_quota q set used = 30 where q.kind = 'audio' and q.user_id = uB;
  set local role authenticated;
  perform private.test_as(uB);
  perform private.test_check(private.test_do(format('insert into storage.objects (bucket_id, name) values (%L, %L)',
    'chat-audio', 'dm/' || pA || '/' || pB || '/many.webm')) = '!too many voice messages', 'Ben uploads a 31st recording today');
  reset role;

  -- ---------- translation ----------
  set local role authenticated;
  perform private.test_as(uA);
  perform public.dm_set_tr(m1, '{"en": {"body": "by Anna"}}'::jsonb);
  perform private.test_as(uB);
  perform public.dm_set_tr(m1, '{"en": {"body": "Hello Anna"}}'::jsonb);
  perform public.dm_set_tr(m1, '{"en": {"body": "changed"}}'::jsonb);
  perform private.test_as(uA);
  perform private.test_check(private.test_try(format('(select tr #>> ''{en,body}'' from public.direct_messages where id = %L)', m1))
    = 'Hello Anna', 'translation is not once and from the author only');

  -- ---------- deleting ----------
  perform private.test_do(format('delete from public.direct_messages where id = %L', m2));
  reset role;
  select count(*) into n from public.direct_messages d where d.id = m2;
  perform private.test_check(n = 1, 'Anna deleted Ben''s message');
  update public.pulses set changed_at = now() - interval '1 hour' where person_id = any (everyone);
  before := now() - interval '1 minute';
  set local role authenticated;
  perform private.test_as(uB);
  perform private.test_do(format('delete from public.direct_messages where id = %L', m2));
  reset role;
  select count(*) into n from public.direct_messages d where d.id = m2;
  perform private.test_check(n = 0, 'Ben cannot delete his own message');
  select count(*) into n from public.pulses p where p.person_id = any (everyone) and p.changed_at > before;
  select count(*) into k from public.pulses p where p.person_id in (pA, pB) and p.changed_at > before;
  perform private.test_check(n = 2 and k = 2, 'deleting pulses others than the two: ' || n || '/' || k);
  set local role authenticated;
  perform private.test_as(uA);
  perform private.test_check(private.test_try(format('(select count(*) from storage.objects where name = %L)', f1)) = '0',
    'Anna still hears the recording of a deleted message');
  reset role;

  -- ---------- leftovers for the daily clean-up ----------
  update storage.objects o set created_at = now() - interval '2 days' where o.bucket_id = 'chat-audio';
  select string_agg(x, ',' order by x) into s1 from public.chat_audio_orphans() x where x like 'dm/%';
  perform private.test_check(s1 = f1 || ',' || f2, 'leftovers are the deleted message''s and the unsent file: ' || coalesce(s1, '-'));
  set local role authenticated;
  perform private.test_as(uB);
  perform private.test_do(format('insert into public.direct_messages (author_id, to_id, body, audio_path, audio_ms) values (%L, %L, %L, %L, 900)',
    pB, pA, '🎤', f2));
  reset role;
  select count(*) into n from public.chat_audio_orphans() x where x = f2;
  perform private.test_check(n = 0, 'a sent recording counts as a leftover');

  -- ---------- no shared circle any more: readable, not writable ----------
  delete from public.circle_members where circle_id = cF and person_id = pB;
  set local role authenticated;
  perform private.test_as(uB);
  perform private.test_check(private.test_try('(select count(*) from public.direct_messages)') = '3',
    'Ben left the circle and cannot read his chat with Anna any more');
  perform private.test_check(private.test_try(format('(select count(*) from storage.objects where name = %L)', f2)) = '1',
    'Ben left the circle and cannot hear his recording');
  perform private.test_check(private.test_do(format('insert into public.direct_messages (author_id, to_id, body) values (%L, %L, %L)',
    pB, pA, 'noch da?')) like '!%', 'Ben writes to Anna without a shared circle');
  perform private.test_check(private.test_do(format('insert into storage.objects (bucket_id, name) values (%L, %L)',
    'chat-audio', 'dm/' || pA || '/' || pB || '/late.webm')) like '!%', 'Ben uploads for Anna without a shared circle');
  perform private.test_as(uA);
  perform private.test_check(private.test_try('(select count(*) from public.direct_messages)') = '4',
    'Anna cannot read her chats any more');
  perform private.test_check(private.test_try(format('(select count(*) from storage.objects where name = %L)', f2)) = '1',
    'Anna cannot hear Ben''s recording any more');
  perform private.test_check(private.test_do(format('insert into public.direct_messages (author_id, to_id, body) values (%L, %L, %L)',
    pA, pB, 'Ben?')) like '!%', 'Anna writes to Ben without a shared circle');
  perform private.test_as(uB);
  perform private.test_do(format('delete from public.direct_messages where id = %L', m1));
  reset role;
  select count(*) into n from public.direct_messages d where d.id = m1;
  perform private.test_check(n = 0, 'Ben cannot delete his message without a shared circle');
  select count(*) into n from public.direct_messages d where d.body = 'Hallo Ben' and d.reply_to is null;
  perform private.test_check(n = 1, 'an answer keeps pointing to a deleted message');

  -- ---------- a person goes ----------
  delete from public.persons where id = pC;
  select count(*) into n from public.direct_messages d where d.id = m3;
  perform private.test_check(n = 0, 'messages of a removed person stay');

  select count(*), count(*) filter (where not r.ok), coalesce(string_agg(r.what, ' | ') filter (where not r.ok), '')
  into n, k, s1 from private.test_result r;
  raise exception 'RESULT %/% passed %', n - k, n, s1;
end;
$$;
