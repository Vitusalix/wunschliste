-- Tests for 018_translate.sql: the language a person reads, and translations stored next to the texts.
-- Run the whole file as one statement. It always ends with an error "RESULT x/y passed ..." on purpose,
-- so every test row, table and function in here is rolled back.
-- Cast: Anna's list, chat and gift ideas are about Anna; Ben and Cara give in circle F, Alma is in F as well, Dora is in G.
-- A translation must reach exactly whoever the text reaches, and Anna must not notice anything of the others' translations.
do $$
declare
  uA uuid := gen_random_uuid(); uL uuid := gen_random_uuid(); uB uuid := gen_random_uuid();
  uC uuid := gen_random_uuid(); uD uuid := gen_random_uuid();
  pA uuid; pL uuid; pB uuid; pC uuid; pD uuid; cF uuid; cG uuid;
  w1 uuid; w2 uuid; m1 uuid; m2 uuid; i1 uuid; nobody uuid := gen_random_uuid();
  t jsonb := '{"title": {"lang": "de", "en": "Jacket"}, "note": {"lang": "de", "en": "green"}}';
  n int; k int; s1 text; e1 text; e2 text;
begin
  -- ---------- tools, rolled back with everything else ----------
  create table private.test_result (what text, ok boolean);
  create table private.test_pulse (person_id uuid);
  grant select, insert, delete on private.test_result, private.test_pulse to authenticated;
  create function private.test_log() returns trigger
  language plpgsql security definer set search_path = '' as $f$
  begin
    insert into private.test_pulse values (new.person_id);
    return null;
  end;
  $f$;
  create trigger zz_test_log after update on public.pulses for each row execute function private.test_log();
  create function private.test_check(passed boolean, label text) returns void
  language sql set search_path = '' as $f$ insert into private.test_result values (label, coalesce(passed, false)) $f$;
  create function private.test_as(u uuid) returns void
  language sql set search_path = '' as $f$
    select set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true)
  $f$;
  create function private.test_pulses(people uuid[]) returns text
  language plpgsql set search_path = '' as $f$
  declare summary text;
  begin
    select string_agg((select count(*) from private.test_pulse t where t.person_id = p.id)::text, '/' order by p.nr)
    into summary from unnest(people) with ordinality p(id, nr);
    delete from private.test_pulse;
    return summary;
  end;
  $f$;
  create function private.test_err(call text) returns text
  language plpgsql set search_path = '' as $f$
  begin
    execute call;
    return 'ok';
  exception when others then
    return sqlstate || ' ' || sqlerrm;
  end;
  $f$;
  create function private.test_tr_of(tab text, row_id uuid) returns jsonb
  language plpgsql security definer set search_path = '' as $f$
  declare result jsonb;
  begin
    execute format('select tr from public.%I where id = $1', tab) into result using row_id;
    return result;
  end;
  $f$;

  -- ---------- setup ----------
  insert into auth.users (id, aud, role, is_anonymous, created_at, updated_at)
  select u, 'authenticated', 'authenticated', true, now(), now() from unnest(array[uA, uL, uB, uC, uD]) u;
  insert into public.circles (name) values ('F') returning id into cF;
  insert into public.circles (name) values ('G') returning id into cG;
  insert into public.persons (display_name, is_admin) values ('Anna', true) returning id into pA;
  insert into public.persons (display_name) values ('Alma') returning id into pL;
  insert into public.persons (display_name) values ('Ben') returning id into pB;
  insert into public.persons (display_name) values ('Cara') returning id into pC;
  insert into public.persons (display_name) values ('Dora') returning id into pD;
  insert into public.circle_members values (cF, pA), (cF, pL), (cF, pB), (cF, pC), (cG, pD);
  insert into public.devices (user_id, person_id) values (uA, pA), (uL, pL), (uB, pB), (uC, pC), (uD, pD);

  -- ---------- rights ----------
  perform private.test_check(has_column_privilege('authenticated', 'public.wishes', 'tr', 'INSERT')
    and has_column_privilege('authenticated', 'public.wishes', 'tr', 'UPDATE')
    and not has_column_privilege('anon', 'public.wishes', 'tr', 'UPDATE')
    and not has_column_privilege('authenticated', 'public.persons', 'lang', 'UPDATE'), 'column rights');
  select count(*) into n from unnest(array['public.set_my_lang(text)', 'public.message_set_tr(uuid, jsonb)', 'public.gift_tr_list()',
    'public.gift_set_tr(uuid, jsonb)']) f where not has_function_privilege('authenticated', f, 'EXECUTE') or has_function_privilege('anon', f, 'EXECUTE');
  perform private.test_check(n = 0, 'function rights: ' || n);
  perform private.test_check(not has_function_privilege('authenticated', 'private.keep_tr_fresh()', 'EXECUTE')
    and not has_function_privilege('anon', 'private.tr_ok(jsonb)', 'EXECUTE'), 'internal functions open');
  select count(*) into n from pg_publication_tables where schemaname = 'public' and tablename in ('wishes', 'messages', 'gifts', 'persons');
  perform private.test_check(n = 0, 'a table with texts is live');

  -- ---------- the language a person reads ----------
  set local role authenticated;
  perform private.test_as(uB);
  perform private.test_check((select lang from public.persons where id = pB) = 'de', 'start value is not German');
  perform public.set_my_lang('en');
  perform private.test_check(private.test_err('select public.set_my_lang(''fr'')') like 'P0001 unknown language%', 'French was taken');
  perform private.test_check(private.test_err('select public.set_my_lang(null)') like 'P0001 unknown language%', 'null was taken');
  perform private.test_as(uC);
  perform private.test_check((select string_agg(display_name || ':' || lang, ' ' order by display_name) from public.persons)
    = 'Alma:de Anna:de Ben:en Cara:de', 'Cara sees the languages wrong');
  perform private.test_as(uD);
  perform private.test_check((select count(*) from public.persons where id = pB) = 0, 'Dora sees Ben');
  perform private.test_check(private.test_err(format('update public.persons set lang = ''en'' where id = %L', pD)) like '42501%', 'lang written directly');

  -- ---------- wishes: same rules as the title ----------
  perform private.test_as(uA);
  insert into public.wishes (owner_id, title, note, tr) values (pA, 'Jacke', 'grün', t) returning id into w1;
  insert into public.wishes (owner_id, title, tr) values (pA, 'Mütze', '{"title": {"lang": "de", "en": "Hat"}}') returning id into w2;
  perform private.test_as(uB);
  perform private.test_check((select tr #>> '{title,en}' from public.wishes where id = w1) = 'Jacket', 'Ben does not see the translation');
  perform private.test_as(uD);
  perform private.test_check((select count(*) from public.wishes where tr is not null) = 0, 'Dora sees a translation');
  perform private.test_as(uA);
  update public.wishes set note = 'dunkelgrün' where id = w1;
  perform private.test_check(private.test_tr_of('wishes', w1) = '{"title": {"lang": "de", "en": "Jacket"}}', 'changed note kept its translation');
  update public.wishes set title = 'Winterjacke', tr = '{"title": {"lang": "de", "en": "Winter jacket"}}' where id = w1;
  perform private.test_check(private.test_tr_of('wishes', w1) #>> '{title,en}' = 'Winter jacket', 'new translation lost');
  update public.wishes set price = '20 €' where id = w1;
  perform private.test_check(private.test_tr_of('wishes', w1) #>> '{title,en}' = 'Winter jacket', 'price change dropped the translation');
  perform private.test_check(private.test_err(format('update public.wishes set tr = ''[]'' where id = %L', w1)) like '23514%'
    and private.test_err(format('update public.wishes set tr = ''{"title": "x"}'' where id = %L', w1)) like '23514%'
    and private.test_err(format('update public.wishes set tr = jsonb_build_object(''title'', jsonb_build_object(''en'', repeat(md5(random()::text), 600))) where id = %L', w1)) like '23514%',
    'odd translations taken');
  -- hidden from Anna once reserved and deleted: her translation work must not reach it, and nothing tells her about it
  perform private.test_as(uB);
  insert into public.reservations (wish_id, reserved_by) values (w2, pB);
  perform private.test_as(uA);
  perform public.delete_wish(w2);
  update public.wishes set tr = '{}' where id = w2;
  get diagnostics n = row_count;
  perform private.test_check(n = 0 and (select count(*) from public.wishes where id = w2) = 0, 'Anna reached a hidden wish');
  perform private.test_as(uB);
  perform private.test_check((select tr #>> '{title,en}' from public.wishes where id = w2) = 'Hat', 'hidden wish lost its translation for Ben');

  -- ---------- chat: Anna never sees it, nor its translation, nor a pulse of it ----------
  perform private.test_as(uB);
  insert into public.messages (list_owner_id, author_id, body, tr)
  values (pA, pB, 'Wer nimmt die Jacke?', '{"body": {"lang": "de", "en": "Who takes the jacket?"}}') returning id into m1;
  insert into public.messages (list_owner_id, author_id, body) values (pA, pB, 'Ich!') returning id into m2;
  perform private.test_pulses(array[pA]);
  perform private.test_as(uA);
  perform private.test_check((select count(*) from public.messages) = 0, 'Anna sees the chat');
  perform public.message_set_tr(m2, '{"body": {"lang": "de", "en": "Anna was here"}}');
  perform private.test_as(uC);
  perform public.message_set_tr(m2, '{"body": {"lang": "de", "en": "Cara was here"}}');
  perform private.test_check((select tr from public.messages where id = m2) is null, 'someone else translated Ben''s message');
  perform private.test_check((select tr #>> '{body,en}' from public.messages where id = m1) = 'Who takes the jacket?', 'Cara misses the translation');
  perform private.test_as(uB);
  perform public.message_set_tr(m2, '{"body": {"lang": "de", "en": "Me!"}}');
  perform public.message_set_tr(m2, '{"body": {"lang": "de", "en": "Me again"}}');
  perform private.test_check(private.test_tr_of('messages', m2) #>> '{body,en}' = 'Me!', 'late translation not set once');
  perform private.test_check(private.test_err(format('select public.message_set_tr(%L, ''"x"'')', m1)) like 'ok'
    and private.test_err(format('select public.message_set_tr(%L, ''"x"'')', nobody)) = 'ok', 'set_tr answers differ');
  perform private.test_check(private.test_pulses(array[pA, pL, pB, pC]) = '0/0/0/0', 'late chat translation pulsed');

  -- ---------- gift ideas for Anna ----------
  i1 := public.gift_add(cF, pA, 'Kopfhörer', null, null, 'schwarz');
  perform private.test_pulses(array[pA]);
  perform public.gift_set_tr(i1, '{"title": {"lang": "de", "en": "Headphones"}, "note": {"lang": "de", "en": "black"}}');
  perform private.test_check(private.test_pulses(array[pA, pL, pB, pC, pD]) = '0/1/1/1/0', 'gift translation pulsed wrong');
  perform private.test_as(uC);
  perform private.test_check((select tr #>> '{title,en}' from public.gift_tr_list() where id = i1) = 'Headphones', 'Cara misses the idea translation');
  e1 := private.test_err(format('select public.gift_set_tr(%L, ''{}'')', i1));
  e2 := private.test_err(format('select public.gift_set_tr(%L, ''{}'')', nobody));
  perform private.test_check(e1 = e2 and e1 like 'P0002%', 'Cara: other answer for a foreign idea: ' || e1 || ' / ' || e2);
  perform private.test_as(uA);
  perform private.test_check((select count(*) from public.gift_tr_list()) = 0, 'Anna sees an idea translation');
  e1 := private.test_err(format('select public.gift_set_tr(%L, ''{}'')', i1));
  perform private.test_check(e1 = e2, 'Anna gets another answer for her idea: ' || e1);
  perform private.test_check(private.test_pulses(array[pA]) = '0', 'Anna got a pulse');
  perform private.test_as(uD);
  perform private.test_check((select count(*) from public.gift_tr_list()) = 0, 'Dora sees an idea translation');
  perform private.test_as(uB);
  perform public.gift_update(i1, 'Kopfhörer', null, null, 'weiß');
  perform private.test_check(private.test_tr_of('gifts', i1) = '{"title": {"lang": "de", "en": "Headphones"}}', 'changed idea note kept its translation');
  reset role;

  select count(*), count(*) filter (where not r.ok), coalesce(string_agg(r.what, ' | ') filter (where not r.ok), '')
  into n, k, s1 from private.test_result r;
  raise exception 'RESULT %/% passed %', n - k, n, s1;
end;
$$;
