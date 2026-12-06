-- Tests for 023_chat_circle.sql: one chat per list and circle, read and written only by members of that circle.
-- Run the whole file as one statement. It always ends with an error "RESULT x/y passed ..." on purpose,
-- so every test row, table and function in here is rolled back.
-- Cast: Anna's list is talked about in circle F (Anna, Ben, Cara) and circle G (Anna, Ben, Dora).
-- Ben is in both, Cara only in F, Dora only in G. Emil shares circle H with Ben only, none with Anna.
do $$
declare
  uA uuid := gen_random_uuid(); uB uuid := gen_random_uuid(); uC uuid := gen_random_uuid();
  uD uuid := gen_random_uuid(); uE uuid := gen_random_uuid();
  pA uuid; pB uuid; pC uuid; pD uuid; pE uuid; cF uuid; cG uuid; cH uuid; wA uuid; wB uuid;
  mC uuid; mD uuid; mBF uuid; mBG uuid; mX uuid;
  n int; k int; s1 text; before timestamptz;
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
  -- 'ok', or the error without its code.
  create function private.test_err(call text) returns text
  language plpgsql set search_path = '' as $f$
  begin
    execute call;
    return 'ok';
  exception when others then
    return sqlerrm;
  end;
  $f$;
  -- Who got a pulse since `since`, as names in order.
  create function private.test_pulsed(since timestamptz, who uuid[]) returns text
  language sql security definer set search_path = '' as $f$
    select coalesce(string_agg(x.display_name, ',' order by x.display_name), '-')
    from public.pulses p join public.persons x on x.id = p.person_id where p.changed_at > since and p.person_id = any (who)
  $f$;
  grant execute on function private.test_pulsed(timestamptz, uuid[]) to authenticated;

  -- ---------- setup (as owner) ----------
  insert into auth.users (id, aud, role, is_anonymous, created_at, updated_at)
  select u, 'authenticated', 'authenticated', true, now(), now() from unnest(array[uA, uB, uC, uD, uE]) u;
  insert into public.circles (name) values ('F') returning id into cF;
  insert into public.circles (name) values ('G') returning id into cG;
  insert into public.circles (name) values ('H') returning id into cH;
  insert into public.persons (display_name) values ('Anna') returning id into pA;
  insert into public.persons (display_name) values ('Ben') returning id into pB;
  insert into public.persons (display_name) values ('Cara') returning id into pC;
  insert into public.persons (display_name) values ('Dora') returning id into pD;
  insert into public.persons (display_name) values ('Emil') returning id into pE;
  insert into public.circle_members values (cF, pA), (cF, pB), (cF, pC), (cG, pA), (cG, pB), (cG, pD), (cH, pB), (cH, pE);
  insert into public.devices (user_id, person_id) values (uA, pA), (uB, pB), (uC, pC), (uD, pD), (uE, pE);
  insert into public.wishes (owner_id, title) values (pA, 'Buch') returning id into wA;
  insert into public.wishes (owner_id, title) values (pB, 'Ball') returning id into wB;

  -- ---------- rights ----------
  select count(*) into n from unnest(array['private.message_circle()', 'private.pulse_chats(uuid[], uuid[])', 'private.pulse_messages()']) f,
    unnest(array['anon', 'authenticated']) r where has_function_privilege(r, f, 'EXECUTE');
  perform private.test_check(n = 0, 'app users may call trigger helpers: ' || n);
  perform private.test_check(has_function_privilege('authenticated', 'private.message_refs_ok(uuid, uuid, uuid, uuid)', 'EXECUTE')
    and not has_function_privilege('anon', 'private.message_refs_ok(uuid, uuid, uuid, uuid)', 'EXECUTE'), 'message_refs_ok rights');
  perform private.test_check(to_regprocedure('private.message_refs_ok(uuid, uuid, uuid)') is null, 'old message_refs_ok left');
  perform private.test_check((select is_nullable from information_schema.columns
    where table_schema = 'public' and table_name = 'messages' and column_name = 'circle_id') = 'NO', 'circle_id may be empty');

  -- ---------- writing: which circle ----------
  set local role authenticated;
  perform private.test_as(uC);
  insert into public.messages (list_owner_id, author_id, body) values (pA, pC, 'Cara ohne Gruppe') returning id, circle_id into mC, s1;
  perform private.test_check(s1 = cF::text, 'Cara''s message did not land in F');
  perform private.test_as(uD);
  insert into public.messages (list_owner_id, author_id, body) values (pA, pD, 'Dora ohne Gruppe') returning id, circle_id into mD, s1;
  perform private.test_check(s1 = cG::text, 'Dora''s message did not land in G');
  perform private.test_as(uB);
  perform private.test_check(private.test_err(format('insert into public.messages (list_owner_id, author_id, body) values (%L, %L, %L)',
    pA, pB, 'x')) = 'pick circle', 'Ben in two circles did not have to pick');
  insert into public.messages (list_owner_id, author_id, body, circle_id) values (pA, pB, 'Ben in F', cF) returning id into mBF;
  insert into public.messages (list_owner_id, author_id, body, circle_id) values (pA, pB, 'Ben in G', cG) returning id into mBG;
  perform private.test_check(private.test_err(format('insert into public.messages (list_owner_id, author_id, body, circle_id) values (%L, %L, %L, %L)',
    pA, pB, 'x', cH)) = 'unknown circle', 'Ben wrote about Anna in H, where Anna is not');
  perform private.test_check(private.test_err(format('insert into public.messages (list_owner_id, author_id, body, circle_id) values (%L, %L, %L, %L)',
    pA, pB, 'x', gen_random_uuid())) = 'unknown circle', 'a circle that does not exist');
  perform private.test_as(uC);
  perform private.test_check(private.test_err(format('insert into public.messages (list_owner_id, author_id, body, circle_id) values (%L, %L, %L, %L)',
    pA, pC, 'x', cG)) = 'unknown circle', 'Cara wrote into G without being in it');
  -- Cara pretends to be Dora: she must not learn that Dora and Anna share a circle.
  perform private.test_check(private.test_err(format('insert into public.messages (list_owner_id, author_id, body) values (%L, %L, %L)',
    pA, pD, 'x')) = 'unknown circle', 'Cara learned something about Dora');
  perform private.test_check(private.test_err(format('insert into public.messages (list_owner_id, author_id, body, circle_id) values (%L, %L, %L, %L)',
    pA, pB, 'x', cF)) like '%row-level security%', 'Cara wrote as Ben');
  perform private.test_as(uE);
  perform private.test_check(private.test_err(format('insert into public.messages (list_owner_id, author_id, body) values (%L, %L, %L)',
    pA, pE, 'x')) = 'unknown circle', 'Emil wrote about Anna');
  perform private.test_as(uA);
  perform private.test_check(private.test_err(format('insert into public.messages (list_owner_id, author_id, body) values (%L, %L, %L)',
    pA, pA, 'x')) = 'unknown circle', 'Anna wrote into her own chat');
  perform private.test_check(private.test_err(format('insert into public.messages (list_owner_id, author_id, body, circle_id) values (%L, %L, %L, %L)',
    pA, pA, 'x', cF)) = 'unknown circle', 'Anna wrote into her own chat in F');

  -- ---------- reading ----------
  perform private.test_check((select count(*) from public.messages) = 0, 'Anna sees her chat');
  perform private.test_as(uB);
  select count(*) filter (where m.circle_id = cF), count(*) filter (where m.circle_id = cG) into n, k from public.messages m;
  perform private.test_check(n = 2 and k = 2, 'Ben does not see both chats: ' || n || '/' || k);
  perform private.test_as(uC);
  select count(*), count(*) filter (where m.circle_id <> cF) into n, k from public.messages m;
  perform private.test_check(n = 2 and k = 0, 'Cara sees more than F: ' || n || '/' || k);
  perform private.test_check(not exists (select 1 from public.messages m where m.id = mD), 'Cara reads Dora''s message by id');
  perform private.test_as(uD);
  select count(*), count(*) filter (where m.circle_id <> cG) into n, k from public.messages m;
  perform private.test_check(n = 2 and k = 0, 'Dora sees more than G: ' || n || '/' || k);
  perform private.test_as(uE);
  perform private.test_check((select count(*) from public.messages) = 0, 'Emil sees Anna''s chat');

  -- ---------- replies and wishes ----------
  perform private.test_as(uB);
  perform private.test_check(private.test_err(format('insert into public.messages (list_owner_id, author_id, body, circle_id, reply_to, wish_id) values (%L, %L, %L, %L, %L, %L)',
    pA, pB, 'ja', cF, mC, wA)) = 'ok', 'Ben cannot reply in F');
  perform private.test_check(private.test_err(format('insert into public.messages (list_owner_id, author_id, body, circle_id, reply_to) values (%L, %L, %L, %L, %L)',
    pA, pB, 'x', cG, mC)) like '%row-level security%', 'a reply in G to a message from F');
  perform private.test_check(private.test_err(format('insert into public.messages (list_owner_id, author_id, body, circle_id, wish_id) values (%L, %L, %L, %L, %L)',
    pA, pB, 'x', cF, wB)) like '%row-level security%', 'a reference to Ben''s own wish');
  perform private.test_as(uC);
  perform private.test_check(private.test_err(format('insert into public.messages (list_owner_id, author_id, body, reply_to) values (%L, %L, %L, %L)',
    pA, pC, 'x', mD)) like '%row-level security%', 'Cara replied to Dora''s message');

  -- ---------- pulses ----------
  reset role;
  update public.pulses set changed_at = now() - interval '1 hour' where person_id in (pA, pB, pC, pD, pE);
  before := now() - interval '1 minute';
  set local role authenticated;
  perform private.test_as(uC);
  insert into public.messages (list_owner_id, author_id, body) values (pA, pC, 'noch eine') returning id into mX;
  perform private.test_check(private.test_pulsed(before, array[pA, pB, pC, pD, pE]) = 'Ben,Cara', 'pulses for a message in F: ' || private.test_pulsed(before, array[pA, pB, pC, pD, pE]));
  reset role;
  update public.pulses set changed_at = now() - interval '1 hour' where person_id in (pA, pB, pC, pD, pE);
  set local role authenticated;
  perform private.test_as(uD);
  delete from public.messages m where m.id = mD;
  perform private.test_check(private.test_pulsed(before, array[pA, pB, pC, pD, pE]) = 'Ben,Dora', 'pulses for a deleted message in G: ' || private.test_pulsed(before, array[pA, pB, pC, pD, pE]));

  -- ---------- deleting ----------
  perform private.test_as(uC);
  delete from public.messages m where m.id = mBF;
  delete from public.messages m where m.id = mX;
  reset role;
  perform private.test_check(exists (select 1 from public.messages m where m.id = mBF), 'Cara deleted Ben''s message');
  perform private.test_check(not exists (select 1 from public.messages m where m.id = mX), 'Cara cannot delete her own message');

  -- ---------- late translation ----------
  set local role authenticated;
  perform private.test_as(uC);
  perform public.message_set_tr(mC, '{"body": {"lang": "de", "en": "Cara without a group"}}');
  reset role;
  perform private.test_check((select m.tr #>> '{body,en}' from public.messages m where m.id = mC) = 'Cara without a group', 'Cara cannot translate in F');
  update public.messages m set tr = null where m.id = mC;
  delete from public.circle_members m where m.circle_id = cF and m.person_id = pC;
  set local role authenticated;
  perform private.test_as(uC);
  perform private.test_check((select count(*) from public.messages) = 0, 'Cara still reads F after leaving it');
  perform public.message_set_tr(mC, '{"body": {"lang": "de", "en": "too late"}}');
  reset role;
  perform private.test_check((select m.tr from public.messages m where m.id = mC) is null, 'Cara translated after leaving F');
  -- Ben leaves G but still shares F with Anna: the chat in G is closed to him all the same.
  delete from public.circle_members m where m.circle_id = cG and m.person_id = pB;
  set local role authenticated;
  perform private.test_as(uB);
  select count(*), count(*) filter (where m.circle_id <> cF) into n, k from public.messages m;
  perform private.test_check(n > 0 and k = 0, 'Ben still reads G after leaving it: ' || n || '/' || k);
  perform public.message_set_tr(mBG, '{"body": {"lang": "de", "en": "too late"}}');
  reset role;
  perform private.test_check((select m.tr from public.messages m where m.id = mBG) is null, 'Ben translated in G after leaving it');

  -- ---------- the circle goes, its chat goes ----------
  delete from public.circles c where c.id = cG;
  perform private.test_check(not exists (select 1 from public.messages m where m.id = mBG), 'chat of a deleted circle stayed');
  perform private.test_check(exists (select 1 from public.messages m where m.id = mC), 'chat of F went with G');

  select count(*), count(*) filter (where not r.ok), coalesce(string_agg(r.what, ' | ') filter (where not r.ok), '')
  into n, k, s1 from private.test_result r;
  raise exception 'RESULT %/% passed %', n - k, n, s1;
end;
$$;
