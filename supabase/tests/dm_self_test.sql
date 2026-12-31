-- Tests for 032_dm_self.sql: the test chat with oneself, for admins only.
-- Run the whole file as one statement. It always ends with an error "RESULT x/y passed ..." on purpose,
-- so every test row, table and function in here is rolled back.
-- Cast: Anna (admin) and Ben share circle F, Hugo is in circle G only, Dora is an admin without a circle.
do $$
declare
  uA uuid := gen_random_uuid(); uB uuid := gen_random_uuid(); uH uuid := gen_random_uuid(); uD uuid := gen_random_uuid();
  pA uuid; pB uuid; pH uuid; pD uuid; cF uuid; cG uuid; m1 uuid; m2 uuid; m3 uuid;
  everyone uuid[]; before timestamptz;
  fA text; fB text;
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
  select u, 'authenticated', 'authenticated', true, now(), now() from unnest(array[uA, uB, uH, uD]) u;
  insert into public.circles (name) values ('F') returning id into cF;
  insert into public.circles (name) values ('G') returning id into cG;
  insert into public.persons (display_name, is_admin) values ('Anna', true) returning id into pA;
  insert into public.persons (display_name) values ('Ben') returning id into pB;
  insert into public.persons (display_name) values ('Hugo') returning id into pH;
  insert into public.persons (display_name, is_admin) values ('Dora', true) returning id into pD;
  insert into public.circle_members values (cF, pA), (cF, pB), (cG, pH);
  insert into public.devices (user_id, person_id) values (uA, pA), (uB, pB), (uH, pH), (uD, pD);
  everyone := array[pA, pB, pH, pD];
  fA := 'dm/' || pA || '/' || pA || '/test.webm';
  fB := 'dm/' || pB || '/' || pB || '/test.webm';

  perform private.test_check(not exists (select 1 from pg_constraint c where c.conname = 'direct_messages_two_people'),
    'the rule against writing to oneself is still there');

  -- ---------- who may write to themselves ----------
  update public.pulses set changed_at = now() - interval '1 hour' where person_id = any (everyone);
  before := now() - interval '1 minute';
  set local role authenticated;
  perform private.test_as(uB);
  perform private.test_check(private.test_do(format('insert into public.direct_messages (author_id, to_id, body) values (%L, %L, %L)',
    pB, pB, 'an mich')) like '!%', 'Ben (no admin) writes to himself');
  perform private.test_check(private.test_do(format('insert into storage.objects (bucket_id, name) values (%L, %L)',
    'chat-audio', fB)) like '!%', 'Ben (no admin) uploads for himself');
  perform private.test_as(uA);
  perform private.test_check(private.test_do(format('insert into public.direct_messages (author_id, to_id, body) values (%L, %L, %L)',
    pB, pB, 'als Ben')) like '!%', 'Anna writes to Ben as Ben');
  perform private.test_check(private.test_do(format('insert into public.direct_messages (author_id, to_id, body) values (%L, %L, %L)',
    pA, pH, 'Hallo Hugo')) like '!%', 'Anna (admin) writes to Hugo without a shared circle');
  perform private.test_check(private.test_do(format('insert into storage.objects (bucket_id, name) values (%L, %L)',
    'chat-audio', 'dm/' || pH || '/' || pA || '/x.webm')) like '!%', 'Anna (admin) uploads for Hugo without a shared circle');
  reset role;
  select count(*) into n from public.pulses p where p.person_id = any (everyone) and p.changed_at > before;
  perform private.test_check(n = 0, 'pulses after refusals: ' || n);
  set local role authenticated;
  perform private.test_as(uA);
  perform private.test_check(private.test_do(format('insert into public.direct_messages (author_id, to_id, body) values (%L, %L, %L)',
    pA, pA, 'Test eins')) = 'ok', 'Anna (admin) cannot write to herself');
  reset role;
  select count(*) into n from public.pulses p where p.person_id = any (everyone) and p.changed_at > before;
  select count(*) into k from public.pulses p where p.person_id = pA and p.changed_at > before;
  perform private.test_check(n = 1 and k = 1, 'a test message pulses others than Anna: ' || n || '/' || k);
  select d.id into m1 from public.direct_messages d where d.body = 'Test eins';
  set local role authenticated;
  perform private.test_as(uD);
  perform private.test_check(private.test_do(format('insert into public.direct_messages (author_id, to_id, body) values (%L, %L, %L)',
    pD, pD, 'Test Dora')) = 'ok', 'Dora (admin without a circle) cannot write to herself');
  perform private.test_as(uB);
  perform private.test_check(private.test_do(format('insert into public.direct_messages (author_id, to_id, body) values (%L, %L, %L)',
    pB, pA, 'Hallo Anna')) = 'ok', 'the chat of two broke: Ben cannot write to Anna');
  reset role;
  select d.id into m2 from public.direct_messages d where d.body = 'Hallo Anna';

  -- ---------- reading ----------
  set local role authenticated;
  perform private.test_as(uA);
  perform private.test_check(private.test_try(format('(select count(*) from public.direct_messages where to_id = author_id)'))
    = '1', 'Anna cannot read her test chat alone');
  perform private.test_as(uB);
  perform private.test_check(private.test_try('(select count(*) from public.direct_messages)') = '1', 'Ben reads a test chat');
  perform private.test_as(uH);
  perform private.test_check(private.test_try('(select count(*) from public.direct_messages)') = '0', 'Hugo reads a test chat');
  perform private.test_as(uD);
  perform private.test_check(private.test_try('(select count(*) from public.direct_messages)') = '1',
    'Dora cannot read her test chat alone');

  -- ---------- replies ----------
  perform private.test_as(uA);
  perform private.test_check(private.test_do(format(
    'insert into public.direct_messages (author_id, to_id, body, reply_to) values (%L, %L, %L, %L)', pA, pA, 'Test zwei', m1)) = 'ok',
    'Anna cannot answer in her test chat');
  perform private.test_check(private.test_do(format(
    'insert into public.direct_messages (author_id, to_id, body, reply_to) values (%L, %L, %L, %L)', pA, pA, 'Test drei', m2)) like '!%',
    'Anna answers Ben''s message inside her test chat');
  perform private.test_as(uB);
  perform private.test_check(private.test_do(format(
    'insert into public.direct_messages (author_id, to_id, body, reply_to) values (%L, %L, %L, %L)', pB, pA, 'Ich auch', m1)) like '!%',
    'Ben answers Anna''s test message');

  -- ---------- recordings ----------
  perform private.test_as(uA);
  perform private.test_check(private.test_do(format('insert into storage.objects (bucket_id, name) values (%L, %L)', 'chat-audio', fA))
    = 'ok', 'Anna (admin) cannot upload for herself');
  perform private.test_check(private.test_do(format('insert into storage.objects (bucket_id, name) values (%L, %L)',
    'chat-audio', 'dm/' || pB || '/' || pA || '/x.webm')) = 'ok', 'Anna cannot upload for Ben any more');
  perform private.test_check(private.test_do(format('insert into storage.objects (bucket_id, name) values (%L, %L)',
    'chat-audio', 'dm/' || pA || '/' || pB || '/fake.webm')) like '!%', 'Anna (admin) uploads to herself into Ben''s folder');
  perform private.test_check(private.test_do(format(
    'insert into public.direct_messages (author_id, to_id, body, audio_path, audio_ms) values (%L, %L, %L, %L, 4000)',
    pA, pA, '🎤', 'dm/' || pB || '/' || pA || '/x.webm')) like '!%', 'Anna sends her recording for Ben in her test chat');
  perform private.test_check(private.test_do(format(
    'insert into public.direct_messages (author_id, to_id, body, audio_path, audio_ms) values (%L, %L, %L, %L, 4000)',
    pA, pA, '🎤', fA)) = 'ok', 'Anna cannot send a recording to herself');
  perform private.test_check(private.test_try(format('(select count(*) from storage.objects where name = %L)', fA)) = '1',
    'Anna cannot hear her test recording');
  perform private.test_as(uB);
  perform private.test_check(private.test_try(format('(select count(*) from storage.objects where name = %L)', fA)) = '0',
    'Ben hears Anna''s test recording');
  perform private.test_check(private.test_do(format(
    'insert into public.direct_messages (author_id, to_id, body, audio_path, audio_ms) values (%L, %L, %L, %L, 4000)',
    pB, pA, '🎤', fA)) like '!%', 'Ben sends Anna''s test recording to her');
  reset role;
  select d.id into m3 from public.direct_messages d where d.audio_path = fA;

  update private.report_quota q set used = 30 where q.kind = 'audio' and q.user_id = uA;
  set local role authenticated;
  perform private.test_as(uA);
  perform private.test_check(private.test_do(format('insert into storage.objects (bucket_id, name) values (%L, %L)',
    'chat-audio', 'dm/' || pA || '/' || pA || '/many.webm')) = '!too many voice messages', 'the test chat has no daily limit');
  reset role;
  update private.report_quota q set used = 0 where q.kind = 'audio' and q.user_id = uA;

  -- ---------- translation ----------
  set local role authenticated;
  perform private.test_as(uA);
  perform public.dm_set_tr(m1, '{"en": {"body": "Test one"}}'::jsonb);
  perform private.test_check(private.test_try(format('(select tr #>> ''{en,body}'' from public.direct_messages where id = %L)', m1))
    = 'Test one', 'a test message gets no translation');
  reset role;

  -- ---------- no admin any more: readable, not writable ----------
  update public.persons set is_admin = false where id = pA;
  set local role authenticated;
  perform private.test_as(uA);
  perform private.test_check(private.test_try('(select count(*) from public.direct_messages where to_id = author_id)') = '3',
    'Anna is no admin any more and cannot read her test chat');
  perform private.test_check(private.test_try(format('(select count(*) from storage.objects where name = %L)', fA)) = '1',
    'Anna is no admin any more and cannot hear her test recording');
  perform private.test_check(private.test_do(format('insert into public.direct_messages (author_id, to_id, body) values (%L, %L, %L)',
    pA, pA, 'noch Admin?')) like '!%', 'Anna writes to herself without being admin');
  perform private.test_check(private.test_do(format('insert into storage.objects (bucket_id, name) values (%L, %L)',
    'chat-audio', 'dm/' || pA || '/' || pA || '/late.webm')) like '!%', 'Anna uploads for herself without being admin');
  perform private.test_do(format('delete from public.direct_messages where id = %L', m3));
  reset role;
  select count(*) into n from public.direct_messages d where d.id = m3;
  perform private.test_check(n = 0, 'Anna cannot delete her test message without being admin');

  -- ---------- leftovers for the daily clean-up ----------
  update storage.objects o set created_at = now() - interval '2 days' where o.bucket_id = 'chat-audio';
  select count(*) into n from public.chat_audio_orphans() x where x = fA;
  perform private.test_check(n = 1, 'the recording of a deleted test message is no leftover');

  -- ---------- a person goes ----------
  delete from public.persons where id = pD;
  select count(*) into n from public.direct_messages d where d.body = 'Test Dora';
  perform private.test_check(n = 0, 'test messages of a removed person stay');

  select count(*), count(*) filter (where not r.ok), coalesce(string_agg(r.what, ' | ') filter (where not r.ok), '')
  into n, k, s1 from private.test_result r;
  raise exception 'RESULT %/% passed %', n - k, n, s1;
end;
$$;
