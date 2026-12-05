-- Tests for 021_feedback.sql: feedback tickets, error reports, admins, the mail parts.
-- Run the whole file as one statement. It always ends with an error "RESULT x/y passed ..." on purpose,
-- so every test row, table and function in here is rolled back.
-- Cast: Anna runs the circle (admin, confirmed address), Ben and Eva are in it, Zed has a device but no person yet,
-- Gil is an admin whose address still waits for its code.
do $$
declare
  uA uuid := gen_random_uuid(); uB uuid := gen_random_uuid(); uE uuid := gen_random_uuid(); uZ uuid := gen_random_uuid();
  pA uuid; pB uuid; pE uuid; pG uuid; cF uuid; tB uuid; tB2 uuid; tE uuid;
  n int; k int; s1 text; i int;
begin
  -- ---------- tools, rolled back with everything else ----------
  create table private.test_result (what text, ok boolean);
  grant select, insert on private.test_result to authenticated, service_role;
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
  create function private.test_errors() returns text
  language sql set search_path = '' as $f$
    select coalesce(string_agg(e.place || '=' || e.count || '/' || e.devices || ':' || e.status, ' ' order by e.place, e.app_version), '')
    from public.app_errors e
  $f$;
  grant execute on function private.test_check(boolean, text), private.test_as(uuid), private.test_try(text),
    private.test_errors() to authenticated, service_role;

  -- ---------- setup (as owner) ----------
  insert into auth.users (id, aud, role, is_anonymous, created_at, updated_at)
  select u, 'authenticated', 'authenticated', true, now(), now() from unnest(array[uA, uB, uE, uZ]) u;
  insert into public.circles (name) values ('F') returning id into cF;
  insert into public.persons (display_name, is_admin) values ('Anna', true) returning id into pA;
  insert into public.persons (display_name, lang) values ('Ben', 'en') returning id into pB;
  insert into public.persons (display_name) values ('Eva') returning id into pE;
  insert into public.persons (display_name, is_admin) values ('Gil', true) returning id into pG;
  insert into public.circle_members values (cF, pA), (cF, pB), (cF, pE);
  insert into public.devices (user_id, person_id) values (uA, pA), (uB, pB), (uE, pE);
  insert into private.mail_addresses (person_id, address) values (pA, 'anna@example.org'), (pB, 'ben@example.org');
  insert into private.mail_addresses (person_id, pending, code_hash, code_expires_at)
  values (pE, 'eva@example.org', repeat('a', 64), now() + interval '15 minutes'),
    (pG, 'gil@example.org', repeat('b', 64), now() + interval '15 minutes');

  -- ---------- rights ----------
  select count(*) into n from unnest(array['public.feedback', 'public.app_errors', 'private.error_devices', 'private.report_quota']) t,
    unnest(array['anon', 'authenticated']) r, unnest(array['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER']) what
  where has_table_privilege(r, t, what);
  perform private.test_check(n = 0, 'devices may touch the tables directly: ' || n);
  select count(*) into n from pg_class c where c.oid in ('public.feedback'::regclass, 'public.app_errors'::regclass,
    'private.error_devices'::regclass, 'private.report_quota'::regclass) and c.relrowsecurity;
  perform private.test_check(n = 4, 'row security on all four tables');
  select count(*) into n from pg_proc p join pg_namespace s on s.oid = p.pronamespace
  where s.nspname = 'public' and (p.proname like 'feedback%' or p.proname like 'admin_feedback%' or p.proname like 'admin_error%'
    or p.proname in ('report_error', 'mail_admin_addresses', 'mail_errors_take')) and has_function_privilege('anon', p.oid, 'EXECUTE');
  perform private.test_check(n = 0, 'anon may call a feedback function: ' || n);
  select count(*) into n from unnest(array['public.mail_admin_addresses()', 'public.mail_errors_take()', 'private.report_spend(text, integer)']) f
  where has_function_privilege('authenticated', f, 'EXECUTE');
  perform private.test_check(n = 0, 'a device may call what hands out addresses or the daily list');
  perform private.test_check(has_function_privilege('service_role', 'public.mail_errors_take()', 'EXECUTE')
    and has_function_privilege('service_role', 'public.mail_admin_addresses()', 'EXECUTE'), 'the server cannot call its functions');
  perform private.test_check(not exists (select 1 from pg_publication_tables where tablename in ('feedback', 'app_errors')), 'live via realtime');

  -- ---------- feedback as a person ----------
  set local role authenticated;
  perform private.test_as(uZ);
  perform private.test_check(private.test_try($q$public.feedback_send('bug', 'x', 'home', 'd', 'v', 'de')$q$) = '!unknown person', 'feedback without a person');
  perform private.test_as(uB);
  tB := public.feedback_send('idea', '  Mehr Farben  ', 'home', 'Android Chrome 131', '2026-12-05', 'en');
  perform private.test_check(tB is not null, 'Ben sends feedback');
  perform private.test_check(private.test_try($q$public.feedback_send('bug', '   ', 'home', 'd', 'v', 'de')$q$) like '!%check%', 'empty text');
  perform private.test_check(private.test_try($q$public.feedback_send('love', 'x', 'home', 'd', 'v', 'de')$q$) like '!%check%', 'unknown kind');
  perform private.test_check(private.test_try($q$public.feedback_send('bug', 'x', 'p/123', 'd', 'v', 'de')$q$) like '!%check%', 'a page with an id');
  perform private.test_check(private.test_try(format('public.feedback_send(%L, %L, %L, %L, %L, %L)', 'bug', repeat('x', 2001), 'home', 'd', 'v', 'de')) like '!%check%', 'too long');
  select count(*), min(m.body) into n, s1 from public.feedback_mine() m;
  perform private.test_check(n = 1 and s1 = 'Mehr Farben', 'own ticket, trimmed: ' || n || ' ' || coalesce(s1, '-'));
  perform private.test_check(private.test_try('(select count(*) from public.feedback)') like '!permission denied%', 'Ben reads the table directly');
  perform private.test_check(private.test_try('(select count(*) from public.admin_feedback_list())') = '!admin only', 'Ben reads all tickets');
  perform private.test_check(private.test_try(format('public.admin_feedback_set(%L, %L, %L)', tB, 'done', 'ok')) = '!admin only', 'Ben answers himself');
  perform private.test_check(public.admin_feedback_new() = 0, 'Ben sees the count of new tickets');
  perform private.test_as(uE);
  select count(*) into n from public.feedback_mine();
  perform private.test_check(n = 0, 'Eva sees Ben''s ticket');
  perform private.test_check(public.feedback_mail_take(tB) is null, 'Eva takes the mail of Ben''s ticket');
  tE := public.feedback_send('bug', 'Knopf klemmt', 'list', 'iPhone Safari 18', '2026-12-05', 'de');
  for i in 1..9 loop perform public.feedback_send('annoy', 'noch ' || i, 'chat', 'd', 'v', 'de'); end loop;
  perform private.test_check(private.test_try($q$public.feedback_send('bug', 'elf', 'home', 'd', 'v', 'de')$q$) = '!too many', 'the 11th of a day');
  perform private.test_as(uB);
  perform private.test_check(public.feedback_mail_take(tB) = 'idea', 'Ben''s ticket goes out once');
  perform private.test_check(public.feedback_mail_take(tB) is null, 'and not twice');
  tB2 := public.feedback_send('bug', 'Zweites', 'me', 'd', 'v', 'en');

  -- ---------- the admin answers ----------
  perform private.test_as(uA);
  select count(*), count(*) filter (where l.person_name = 'Ben' and l.lang = 'en') into n, k from public.admin_feedback_list() l;
  perform private.test_check(n = 12 and k = 2, 'Anna sees all tickets with names: ' || n || '/' || k);
  perform private.test_check(public.admin_feedback_new() = 12, 'new tickets: ' || public.admin_feedback_new());
  perform private.test_check(private.test_try('(select count(*) from public.feedback)') like '!permission denied%', 'Anna reads the table directly');
  perform public.admin_feedback_set(tB, 'doing', ' Gute Idee, kommt. ');
  perform private.test_check(private.test_try(format('public.admin_feedback_set(%L, %L, null)', tB, 'maybe')) like '!%check%', 'unknown status');
  perform private.test_check(private.test_try(format('public.admin_feedback_set(%L, %L, null)', gen_random_uuid(), 'done')) = '!unknown ticket', 'unknown ticket');
  perform public.admin_feedback_set(tB2, 'dropped', null);
  select l.id into s1 from public.admin_feedback_list() l limit 1;
  perform private.test_check(s1::uuid not in (tB2), 'dropped ones come last');
  perform private.test_as(uE);
  perform private.test_check(public.feedback_news() = 0, 'Eva gets Ben''s news: ' || public.feedback_news());
  perform private.test_as(uB);
  perform private.test_check(public.feedback_news() = 2, 'Ben has news: ' || public.feedback_news());
  select m.answer || '|' || m.status into s1 from public.feedback_mine() m where m.id = tB;
  perform private.test_check(s1 = 'Gute Idee, kommt.|doing', 'Ben sees answer and status: ' || coalesce(s1, '-'));
  perform public.feedback_seen();
  perform private.test_check(public.feedback_news() = 0, 'seen');
  perform private.test_as(uE);
  perform private.test_check(public.feedback_news() = 0, 'Eva got Ben''s news');
  perform private.test_as(uA);
  perform public.admin_feedback_set(tB, 'doing', 'Gute Idee, kommt.');
  perform private.test_as(uB);
  perform private.test_check(public.feedback_news() = 0, 'saving the same again is news');
  perform private.test_as(uA);
  perform public.admin_feedback_set(tB, 'done', 'Gute Idee, kommt.');
  perform private.test_as(uB);
  perform private.test_check(public.feedback_news() = 1, 'a new status is news');

  -- ---------- errors ----------
  perform private.test_as(uB);
  perform public.report_error('error', 'js/a.js:1', 'x is undefined', 'home', 'Android', 'v1');
  perform public.report_error('error', 'js/a.js:1', 'x is undefined', 'home', 'Android', 'v1');
  perform public.report_error('error', 'js/a.js:1', 'x is undefined', 'home', 'Android', 'v2');
  perform private.test_check(private.test_try('(select count(*) from public.app_errors)') like '!permission denied%', 'Ben reads the errors directly');
  perform private.test_check(private.test_try('(select count(*) from public.admin_errors_list())') = '!admin only', 'Ben reads the errors');
  perform private.test_as(uE);
  perform public.report_error('error', 'js/a.js:1', 'x is undefined', 'list', 'iPhone', 'v1');
  perform private.test_as(uZ);
  perform public.report_error('error', 'js/z.js:9', 'from nobody', 'home', 'd', 'v1');
  reset role;
  perform private.test_check(private.test_errors() = 'js/a.js:1=3/2:new js/a.js:1=1/1:new', 'counted together: ' || private.test_errors());
  perform private.test_check(not exists (select 1 from public.app_errors e where e.first_day <> (now() at time zone 'Europe/Berlin')::date), 'days only');
  set local role authenticated;
  perform private.test_as(uA);
  select count(*) into n from public.admin_errors_list();
  perform private.test_check(n = 2, 'Anna sees the errors: ' || n);
  select e.id into tE from public.admin_errors_list() e where e.app_version = 'v1';
  perform public.admin_error_set(tE, 'done');
  perform private.test_check(private.test_try(format('public.admin_error_set(%L, %L)', tE, 'gone')) like '!%check%', 'unknown error status');
  perform private.test_as(uB);
  perform public.report_error('error', 'js/a.js:1', 'x is undefined', 'home', 'Android', 'v1');
  reset role;
  perform private.test_check(private.test_errors() like 'js/a.js:1=4/2:new %', 'a fixed error is back: ' || private.test_errors());
  set local role authenticated;
  perform private.test_as(uE);
  for i in 1..25 loop perform public.report_error('promise', 'js/many.js:' || i, 'm', 'home', 'd', 'v1'); end loop;
  reset role;
  select count(*) into n from public.app_errors e where e.place like 'js/many.js:%';
  perform private.test_check(n = 20, 'new kinds per device and day: ' || n);
  set local role authenticated;
  perform private.test_as(uE);
  for i in 1..300 loop perform public.report_error('error', 'js/a.js:1', 'x is undefined', 'list', 'iPhone', 'v1'); end loop;
  reset role;
  select e.count into n from public.app_errors e where e.place = 'js/a.js:1' and e.app_version = 'v1';
  perform private.test_check(n = 4 + 300 - 26, 'reports per device and day: ' || n);

  -- ---------- the mail parts ----------
  set local role service_role;
  -- only the made-up addresses: on the real database the real admins are there too
  select coalesce(string_agg(coalesce(m.mail, 'null') || '=' || m.lang, ' ' order by m.mail), '') into s1 from public.mail_admin_addresses() m
  where m.mail is null or m.mail like '%@example.org';
  select count(*), sum(t.new_count) into n, k from public.mail_errors_take() t;
  select count(*) into i from public.mail_errors_take();
  reset role;
  perform private.test_check(s1 = 'anna@example.org=de', 'admin addresses: ' || s1);
  perform private.test_check(n = 22 and k = 299, 'daily errors: ' || n || ' / ' || k);
  perform private.test_check(i = 0, 'told twice: ' || i);
  set local role authenticated;
  perform private.test_as(uB);
  perform public.report_error('error', 'js/a.js:1', 'x is undefined', 'home', 'Android', 'v2');
  set local role service_role;
  select string_agg(t.place || '=' || t.new_count, ' ') into s1 from public.mail_errors_take() t;
  reset role;
  perform private.test_check(s1 = 'js/a.js:1=1', 'only the new one: ' || coalesce(s1, '-'));
  update public.app_errors e set status = 'dropped', count = e.count + 5 where e.app_version = 'v2';
  set local role service_role;
  select count(*) into n from public.mail_errors_take();
  reset role;
  perform private.test_check(n = 0, 'dropped errors in the mail');

  -- ---------- gone with the person, and after 90 days ----------
  delete from public.persons where id = pB;
  perform private.test_check(not exists (select 1 from public.feedback f where f.person_id = pB), 'tickets of a removed person stay');
  update public.app_errors e set last_day = last_day - 91 where e.app_version = 'v2';
  set local role authenticated;
  perform private.test_as(uA);
  perform public.report_error('error', 'js/new.js:1', 'n', 'home', 'd', 'v3');
  reset role;
  perform private.test_check(not exists (select 1 from public.app_errors e where e.app_version = 'v2'), 'old errors stay');
  perform private.test_check(not exists (select 1 from private.error_devices d where not exists (select 1 from public.app_errors e where e.id = d.error_id)), 'devices of gone errors stay');

  select count(*), count(*) filter (where not r.ok), coalesce(string_agg(r.what, ' | ') filter (where not r.ok), '')
  into n, k, s1 from private.test_result r;
  raise exception 'RESULT %/% passed %', n - k, n, s1;
end;
$$;
