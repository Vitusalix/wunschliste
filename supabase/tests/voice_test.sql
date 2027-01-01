-- Tests for 030_voice.sql: who may upload and hear a recording, messages with a recording, the daily limit, leftovers.
-- Run the whole file as one statement. It always ends with an error "RESULT x/y passed ..." on purpose,
-- so every test row, table and function in here is rolled back.
-- Cast: Anna has the list (circle F), Ben and Carl are her givers in F, Hugo is in circle G only,
-- uX is signed in without a device.
do $$
declare
  uA uuid := gen_random_uuid(); uB uuid := gen_random_uuid(); uC uuid := gen_random_uuid(); uH uuid := gen_random_uuid();
  uX uuid := gen_random_uuid();
  pA uuid; pB uuid; pC uuid; pH uuid; cF uuid; cG uuid; m1 uuid;
  f1 text; f2 text; f3 text;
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
  f1 := cF || '/' || pA || '/' || pB || '/one.webm';
  f2 := cF || '/' || pA || '/' || pB || '/two.m4a';
  f3 := cF || '/' || pA || '/' || pB || '/three.ogg';

  -- ---------- rights and bucket ----------
  select count(*) into n from storage.buckets b
  where b.id = 'chat-audio' and not b.public and b.file_size_limit = 3145728 and 'audio/webm' = any (b.allowed_mime_types)
    and 'audio/mp4' = any (b.allowed_mime_types) and not 'image/jpeg' = any (b.allowed_mime_types);
  perform private.test_check(n = 1, 'the bucket is not private, small and audio only');
  perform private.test_check(not has_function_privilege('authenticated', 'public.chat_audio_orphans()', 'EXECUTE')
    and not has_function_privilege('anon', 'public.chat_audio_orphans()', 'EXECUTE'), 'devices may list leftovers');
  perform private.test_check(has_function_privilege('service_role', 'public.chat_audio_orphans()', 'EXECUTE'),
    'the server cannot list leftovers');
  perform private.test_check(not has_function_privilege('anon', 'private.audio_upload_ok(text, text)', 'EXECUTE')
    and not has_function_privilege('anon', 'private.hears_audio(text)', 'EXECUTE'), 'anon may use the checks');
  perform private.test_check(not has_column_privilege('authenticated', 'public.messages', 'audio_path', 'UPDATE'),
    'devices may change a recording later');

  -- ---------- uploads ----------
  perform set_config('storage.allow_delete_query', 'true', true);
  set local role authenticated;
  perform private.test_as(uB);
  perform private.test_check(private.test_do(format('insert into storage.objects (bucket_id, name) values (%L, %L)',
    'wish-images', cF || '/' || pA || '/' || pB || '/x.jpg')) like '!%', 'a picture lands in a chat folder of another bucket');
  reset role;
  select count(*) into n from private.report_quota q where q.kind = 'audio' and q.user_id = any (array[uA, uB, uC, uH, uX]);
  perform private.test_check(n = 0, 'a picture counted as a recording: ' || n);
  set local role authenticated;
  perform private.test_as(uB);
  perform private.test_check(private.test_do(format('insert into storage.objects (bucket_id, name) values (%L, %L)', 'chat-audio', f1))
    = 'ok', 'Ben cannot upload into his folder');
  perform private.test_check(private.test_do(format('insert into storage.objects (bucket_id, name) values (%L, %L)',
    'chat-audio', cF || '/' || pA || '/' || pC || '/x.webm')) like '!%', 'Ben uploads into Carl''s folder');
  perform private.test_check(private.test_do(format('insert into storage.objects (bucket_id, name) values (%L, %L)',
    'chat-audio', cG || '/' || pH || '/' || pB || '/x.webm')) like '!%', 'Ben uploads into a chat of a stranger''s circle');
  perform private.test_check(private.test_do(format('insert into storage.objects (bucket_id, name) values (%L, %L)',
    'chat-audio', pB || '/x.webm')) like '!%', 'Ben uploads outside of a chat');
  perform private.test_as(uA);
  perform private.test_check(private.test_do(format('insert into storage.objects (bucket_id, name) values (%L, %L)',
    'chat-audio', cF || '/' || pA || '/' || pA || '/x.webm')) like '!%', 'Anna uploads into the chat about her own list');
  perform private.test_as(uX);
  perform private.test_check(private.test_do(format('insert into storage.objects (bucket_id, name) values (%L, %L)',
    'chat-audio', cF || '/' || pA || '/' || uX || '/x.webm')) like '!%', 'a stranger without a device uploads');
  perform private.test_as(uB);
  perform private.test_do(format('insert into storage.objects (bucket_id, name) values (%L, %L), (%L, %L)',
    'chat-audio', f2, 'chat-audio', f3));
  reset role;
  -- only the files of this test: real recordings may lie in the same bucket
  select count(*) into n from storage.objects o where o.bucket_id = 'chat-audio'
    and o.name like any (array[cF || '/%', cG || '/%', pB || '/%']);
  perform private.test_check(n = 3, 'three recordings stored: ' || n);
  update private.report_quota q set used = 30 where q.kind = 'audio' and q.user_id = uB;
  set local role authenticated;
  perform private.test_as(uB);
  perform private.test_check(private.test_do(format('insert into storage.objects (bucket_id, name) values (%L, %L)',
    'chat-audio', cF || '/' || pA || '/' || pB || '/many.webm')) = '!too many voice messages',
    'Ben uploads a 31st recording today');
  reset role;

  -- ---------- messages with a recording ----------
  set local role authenticated;
  perform private.test_as(uB);
  perform private.test_check(private.test_do(format(
    'insert into public.messages (list_owner_id, author_id, circle_id, body, audio_path, audio_ms) values (%L, %L, %L, %L, %L, 5000)',
    pA, pB, cF, '🎤', cF || '/' || pA || '/' || pB || '/missing.webm')) like '!%', 'a message with a recording that is not there');
  perform private.test_check(private.test_do(format(
    'insert into public.messages (list_owner_id, author_id, circle_id, body, audio_path, audio_ms) values (%L, %L, %L, %L, %L, 5000)',
    pA, pB, cG, '🎤', f1)) like '!%', 'a message pointing into another chat''s folder');
  perform private.test_check(private.test_do(format(
    'insert into public.messages (list_owner_id, author_id, circle_id, body, audio_path) values (%L, %L, %L, %L, %L)',
    pA, pB, cF, '🎤', f1)) like '!%', 'a recording without its length');
  perform private.test_check(private.test_do(format(
    'insert into public.messages (list_owner_id, author_id, circle_id, body, audio_path, audio_ms) values (%L, %L, %L, %L, %L, 120001)',
    pA, pB, cF, '🎤', f1)) like '!%', 'a recording longer than two minutes');
  perform private.test_as(uC);
  perform private.test_check(private.test_do(format(
    'insert into public.messages (list_owner_id, author_id, circle_id, body, audio_path, audio_ms) values (%L, %L, %L, %L, %L, 5000)',
    pA, pC, cF, '🎤', f1)) like '!%', 'Carl sends Ben''s recording as his own');
  perform private.test_as(uB);
  perform private.test_check(private.test_do(format(
    'insert into public.messages (list_owner_id, author_id, circle_id, body, audio_path, audio_ms) values (%L, %L, %L, %L, %L, 5000)',
    pA, pB, cF, '🎤', f1)) = 'ok', 'Ben cannot send his recording');
  perform private.test_check(private.test_do(format('insert into public.messages (list_owner_id, author_id, circle_id, body) values (%L, %L, %L, %L)',
    pA, pB, cF, 'nur Text')) = 'ok', 'a text message without a recording');
  perform private.test_check(private.test_do(format(
    'insert into public.messages (list_owner_id, author_id, circle_id, body, audio_path, audio_ms) values (%L, %L, %L, %L, %L, 120000)',
    pA, pB, cF, 'Hört mal', f2)) = 'ok', 'a recording of two minutes with text');
  perform private.test_check(private.test_do(format('update public.messages set audio_path = %L where audio_path = %L', f3, f1)) like '!%'
    or not exists (select 1 from public.messages m where m.audio_path = f3), 'Ben swaps a recording later');
  reset role;
  select m.id into m1 from public.messages m where m.audio_path = f1;

  -- ---------- who hears ----------
  set local role authenticated;
  perform private.test_as(uC);
  perform private.test_check(private.test_try(format('(select count(*) from storage.objects where bucket_id = %L)', 'chat-audio')) = '2',
    'Carl cannot hear the two sent recordings');
  perform private.test_as(uB);
  perform private.test_check(private.test_try(format('(select count(*) from storage.objects where bucket_id = %L)', 'chat-audio')) = '3',
    'Ben cannot reach all his files');
  perform private.test_as(uA);
  perform private.test_check(private.test_try(format('(select count(*) from storage.objects where bucket_id = %L)', 'chat-audio')) = '0',
    'Anna hears recordings about her own list');
  perform private.test_as(uH);
  perform private.test_check(private.test_try(format('(select count(*) from storage.objects where bucket_id = %L)', 'chat-audio')) = '0',
    'Hugo hears recordings of a stranger''s circle');
  perform private.test_as(uX);
  perform private.test_check(private.test_try(format('(select count(*) from storage.objects where bucket_id = %L)', 'chat-audio')) = '0',
    'a stranger hears recordings');

  -- ---------- deleting ----------
  perform private.test_as(uC);
  perform private.test_do(format('delete from storage.objects where name = %L', f1));
  reset role;
  select count(*) into n from storage.objects o where o.name = f1;
  perform private.test_check(n = 1, 'Carl deleted Ben''s recording');
  set local role authenticated;
  perform private.test_as(uB);
  perform private.test_do(format('delete from public.messages where id = %L', m1));
  perform private.test_as(uC);
  perform private.test_check(private.test_try(format('(select count(*) from storage.objects where name = %L)', f1)) = '0',
    'Carl still hears the recording of a deleted message');
  reset role;

  -- ---------- leftovers for the daily clean-up ----------
  update storage.objects o set created_at = now() - interval '2 days' where o.bucket_id = 'chat-audio' and o.name like cF || '/%';
  select string_agg(x, ',' order by x) into s1 from public.chat_audio_orphans() x where x like cF || '/%';
  perform private.test_check(s1 = f1 || ',' || f3, 'leftovers are the deleted message''s and the unsent file: ' || coalesce(s1, '-'));
  update storage.objects o set created_at = now() where o.name = f3;
  select count(*) into n from public.chat_audio_orphans() x where x = f3;
  perform private.test_check(n = 0, 'a fresh upload counts as a leftover');
  set local role authenticated;
  perform private.test_as(uB);
  perform private.test_do(format('delete from storage.objects where name = %L', f1));
  reset role;
  select count(*) into n from storage.objects o where o.name = f1;
  perform private.test_check(n = 0, 'Ben cannot delete his own file');

  -- ---------- leaving the circle ----------
  delete from public.circle_members where circle_id = cF and person_id = pC;
  set local role authenticated;
  perform private.test_as(uC);
  perform private.test_check(private.test_try(format('(select count(*) from storage.objects where bucket_id = %L)', 'chat-audio')) = '0',
    'Carl left the circle and still hears its recordings');
  reset role;

  select count(*), count(*) filter (where not r.ok), coalesce(string_agg(r.what, ' | ') filter (where not r.ok), '')
  into n, k, s1 from private.test_result r;
  raise exception 'RESULT %/% passed %', n - k, n, s1;
end;
$$;
