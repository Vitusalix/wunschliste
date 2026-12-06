-- Tests for 026_news.sql: who may write news, who reads them, translation, pulses.
-- Run the whole file as one statement. It always ends with an error "RESULT x/y passed ..." on purpose,
-- so every test row, table and function in here is rolled back.
-- Cast: Anna is admin in circle F, Gina is admin in circle G, Ben is in F, Hugo in G, Kim is in F without a device,
-- Zoe has a device but is in no circle, uX is signed in without a device.
do $$
declare
  uA uuid := gen_random_uuid(); uB uuid := gen_random_uuid(); uG uuid := gen_random_uuid(); uH uuid := gen_random_uuid();
  uZ uuid := gen_random_uuid(); uX uuid := gen_random_uuid();
  pA uuid; pB uuid; pG uuid; pH uuid; pK uuid; pZ uuid; cF uuid; cG uuid;
  n1 uuid; n2 uuid; stamp timestamptz;
  n int; k int; s1 text; before timestamptz;
  everyone uuid[];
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
  select u, 'authenticated', 'authenticated', true, now(), now() from unnest(array[uA, uB, uG, uH, uZ, uX]) u;
  insert into public.circles (name) values ('F') returning id into cF;
  insert into public.circles (name) values ('G') returning id into cG;
  insert into public.persons (display_name, is_admin) values ('Anna', true) returning id into pA;
  insert into public.persons (display_name, is_admin) values ('Gina', true) returning id into pG;
  insert into public.persons (display_name) values ('Ben') returning id into pB;
  insert into public.persons (display_name) values ('Hugo') returning id into pH;
  insert into public.persons (display_name) values ('Kim') returning id into pK;
  insert into public.persons (display_name) values ('Zoe') returning id into pZ;
  insert into public.circle_members values (cF, pA), (cF, pB), (cF, pK), (cG, pG), (cG, pH);
  insert into public.devices (user_id, person_id) values (uA, pA), (uB, pB), (uG, pG), (uH, pH), (uZ, pZ);
  everyone := array[pA, pB, pG, pH, pK, pZ];
  update public.pulses set changed_at = now() - interval '1 hour' where person_id = any (everyone);
  before := now() - interval '1 minute';

  -- ---------- rights ----------
  perform private.test_check(not has_function_privilege('anon', 'public.admin_news_save(text, uuid)', 'EXECUTE'), 'anon may save');
  perform private.test_check(not has_function_privilege('anon', 'public.admin_news_delete(uuid)', 'EXECUTE'), 'anon may delete');
  perform private.test_check(not has_function_privilege('anon', 'public.news_set_tr(uuid, jsonb)', 'EXECUTE'), 'anon may translate');
  perform private.test_check(has_function_privilege('authenticated', 'public.admin_news_save(text, uuid)', 'EXECUTE')
    and has_function_privilege('authenticated', 'public.admin_news_delete(uuid)', 'EXECUTE')
    and has_function_privilege('authenticated', 'public.news_set_tr(uuid, jsonb)', 'EXECUTE'), 'devices cannot call them');
  perform private.test_check(not has_function_privilege('authenticated', 'private.pulse_everyone()', 'EXECUTE'), 'devices may pulse everyone');
  perform private.test_check(not has_table_privilege('anon', 'public.news', 'SELECT'), 'anon may read the table');
  perform private.test_check(has_table_privilege('authenticated', 'public.news', 'SELECT'), 'devices cannot read the table');
  perform private.test_check(not has_table_privilege('authenticated', 'public.news', 'INSERT')
    and not has_table_privilege('authenticated', 'public.news', 'UPDATE')
    and not has_table_privilege('authenticated', 'public.news', 'DELETE'), 'devices may write the table directly');

  -- ---------- who may write ----------
  set local role authenticated;
  perform private.test_as(uB);
  perform private.test_check(private.test_try('public.admin_news_save(''Hallo'')') = '!admin only', 'Ben writes news');
  perform private.test_as(uZ);
  perform private.test_check(private.test_try('public.admin_news_save(''Hallo'')') = '!admin only', 'Zoe writes news');
  perform private.test_as(uX);
  perform private.test_check(private.test_try('public.admin_news_save(''Hallo'')') = '!admin only', 'a stranger writes news');
  perform private.test_as(uA);
  perform private.test_check(private.test_do('insert into public.news (author_id, body) values (private.me(), ''x'')') like '!%',
    'Anna writes the table directly');
  perform private.test_check(private.test_try('public.admin_news_save(''   '')') = '!empty news', 'empty note');
  perform private.test_check(private.test_try('public.admin_news_save(null)') = '!empty news', 'no note');
  perform private.test_check(private.test_try(format('public.admin_news_save(%L)', repeat('x', 2001))) = '!news too long', 'too long');
  reset role;
  select count(*) into n from public.news;
  perform private.test_check(n = 0, 'notes after refusals: ' || n);
  select count(*) into n from public.pulses p where p.person_id = any (everyone) and p.changed_at > before;
  perform private.test_check(n = 0, 'pulses after refusals: ' || n);

  -- ---------- a new note ----------
  set local role authenticated;
  perform private.test_as(uA);
  n1 := public.admin_news_save('  Neu: Fotos für Kinder  ');
  reset role;
  select count(*) into n from public.news;
  perform private.test_check(n = 1, 'one note saved: ' || n);
  select x.body, x.created_at into s1, stamp from public.news x where x.id = n1;
  perform private.test_check(s1 = 'Neu: Fotos für Kinder', 'trimmed: ' || coalesce(s1, '-'));
  select count(*) into n from public.news x where x.id = n1 and x.author_id = pA and x.tr is null and x.pushed_at is null;
  perform private.test_check(n = 1, 'author Anna, no translation, not pushed');
  select count(*) into n from public.pulses p where p.person_id = any (everyone) and p.changed_at > before;
  perform private.test_check(n = 6, 'everybody got a pulse, across circles: ' || n);

  -- ---------- who reads ----------
  set local role authenticated;
  perform private.test_as(uB);
  perform private.test_check(private.test_try('(select count(*) from public.news)') = '1', 'Ben reads it');
  perform private.test_as(uH);
  perform private.test_check(private.test_try('(select count(*) from public.news)') = '1', 'Hugo in another circle reads it');
  perform private.test_as(uG);
  perform private.test_check(private.test_try('(select count(*) from public.news)') = '1', 'Gina reads it');
  perform private.test_as(uZ);
  perform private.test_check(private.test_try('(select count(*) from public.news)') = '1', 'Zoe without a circle reads it');
  perform private.test_as(uX);
  perform private.test_check(private.test_try('(select count(*) from public.news)') = '0', 'a stranger without a device reads it');
  perform private.test_as(uB);
  perform private.test_check(private.test_do(format('update public.news set body = %L', 'x')) like '!%', 'Ben changes it directly');
  perform private.test_check(private.test_do('delete from public.news') like '!%', 'Ben deletes it directly');
  perform private.test_check(private.test_try(format('public.admin_news_delete(%L)', n1)) = '!admin only', 'Ben deletes it');
  perform private.test_check(private.test_try(format('public.admin_news_save(%L, %L)', 'x', n1)) = '!admin only', 'Ben changes it');
  perform private.test_check(private.test_try(format('public.news_set_tr(%L, %L)', n1, '{"body":{"lang":"de","en":"x"}}'))
    = '!admin only', 'Ben translates it');
  reset role;

  -- ---------- translation ----------
  update public.pulses set changed_at = now() - interval '1 hour' where person_id = any (everyone);
  set local role authenticated;
  perform private.test_as(uA);
  perform private.test_check(private.test_try(format('public.news_set_tr(%L, %L)', n1, '{"body":"x"}')) like '!%', 'a bad translation');
  perform public.news_set_tr(n1, '{"body":{"lang":"de","en":"New: photos for children"}}');
  perform public.news_set_tr(n1, '{"body":{"lang":"de","en":"other"}}');
  perform private.test_check(private.test_try(format('public.news_set_tr(%L, %L)', gen_random_uuid(), '{}')) not like '!%',
    'a note that is not there');
  reset role;
  select x.tr #>> '{body,en}' into s1 from public.news x where x.id = n1;
  perform private.test_check(s1 = 'New: photos for children', 'first translation stays: ' || coalesce(s1, '-'));
  select count(*) into n from public.pulses p where p.person_id = any (everyone) and p.changed_at > before;
  perform private.test_check(n = 6, 'everybody got a pulse for the translation: ' || n);

  -- ---------- changing ----------
  set local role authenticated;
  perform private.test_as(uG);
  perform private.test_check(private.test_try(format('public.admin_news_save(%L, %L)', 'x', gen_random_uuid())) = '!unknown news',
    'change a note that is not there');
  perform private.test_check(private.test_try(format('public.admin_news_save(%L, %L)', ' ', n1)) = '!empty news', 'change to empty');
  perform public.admin_news_save('Neu: Fotos für Kinder', n1);
  reset role;
  select count(*) into n from public.news x where x.id = n1 and x.tr is not null and x.updated_at = stamp;
  perform private.test_check(n = 1, 'same text keeps translation and time');
  set local role authenticated;
  perform private.test_as(uG);
  perform public.admin_news_save('Neu: Fotos für Kinder und Betreuer', n1);
  reset role;
  select count(*) into n from public.news x
  where x.id = n1 and x.tr is null and x.author_id = pA and x.body = 'Neu: Fotos für Kinder und Betreuer';
  perform private.test_check(n = 1, 'Gina changed it: new text, no translation, author stays Anna');
  set local role authenticated;
  perform private.test_as(uA);
  perform public.news_set_tr(n1, '{"body":{"lang":"de","en":"New: photos for children and caretakers"}}');
  n2 := public.admin_news_save(repeat('y', 2000));
  reset role;
  select x.tr #>> '{body,en}' into s1 from public.news x where x.id = n1;
  perform private.test_check(s1 = 'New: photos for children and caretakers', 'translated again after the change: ' || coalesce(s1, '-'));
  select count(*) into n from public.news;
  perform private.test_check(n = 2 and n2 is not null, '2000 letters are fine: ' || n);

  -- ---------- deleting ----------
  update public.pulses set changed_at = now() - interval '1 hour' where person_id = any (everyone);
  set local role authenticated;
  perform private.test_as(uA);
  perform private.test_check(private.test_try(format('public.admin_news_delete(%L)', gen_random_uuid())) = '!unknown news',
    'delete a note that is not there');
  perform private.test_as(uG);
  perform public.admin_news_delete(n2);
  reset role;
  select count(*) into n from public.news;
  perform private.test_check(n = 1, 'Gina deleted one: ' || n);
  select count(*) into n from public.pulses p where p.person_id = any (everyone) and p.changed_at > before;
  perform private.test_check(n = 6, 'everybody got a pulse for the delete: ' || n);

  -- ---------- an admin no more, an author gone ----------
  update public.persons set is_admin = false where id = pG;
  set local role authenticated;
  perform private.test_as(uG);
  perform private.test_check(private.test_try(format('public.admin_news_delete(%L)', n1)) = '!admin only', 'Gina, no admin any more');
  reset role;
  delete from public.devices where person_id = pA;
  delete from public.persons where id = pA;
  select count(*) into n from public.news x where x.id = n1 and x.author_id is null;
  perform private.test_check(n = 1, 'the note stays when its author is gone');
  set local role authenticated;
  perform private.test_as(uH);
  perform private.test_check(private.test_try('(select count(*) from public.news)') = '1', 'Hugo still reads it');
  reset role;

  select count(*), count(*) filter (where not r.ok), coalesce(string_agg(r.what, ' | ') filter (where not r.ok), '')
  into n, k, s1 from private.test_result r;
  raise exception 'RESULT %/% passed %', n - k, n, s1;
end;
$$;
