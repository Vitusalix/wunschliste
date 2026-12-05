-- Tests for 014_mail.sql: own address with a code, events, who gets which mail.
-- Run the whole file as one statement. It always ends with an error "RESULT x/y passed ..." on purpose,
-- so every test row, table and function in here is rolled back.
-- Cast: Anna runs circle F, Gina runs circle G, Ben and Eva are in F, Hugo only in G.
do $$
declare
  uA uuid := gen_random_uuid(); uB uuid := gen_random_uuid(); uG uuid := gen_random_uuid(); uE uuid := gen_random_uuid();
  uH uuid := gen_random_uuid();
  pA uuid; pB uuid; pG uuid; pE uuid; pH uuid; cF uuid; cG uuid; ev uuid; ev2 uuid;
  today date := (now() at time zone 'Europe/Berlin')::date;
  n int; k int; ok boolean; s1 text; code text; j jsonb; d date;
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
  -- the addresses that a reminder run hands out, as text
  create function private.test_take() returns text
  language sql set search_path = '' as $f$
    select coalesce(string_agg(t.weeks || ':' || t.mail, ' ' order by t.weeks, t.mail), '') from public.mail_reminders_take() t
  $f$;
  create function private.test_new_event(circle uuid, about uuid, occurs date, made timestamptz) returns uuid
  language sql set search_path = '' as $f$
    insert into public.events (circle_id, title, day, month, person_id, created_at)
    values (circle, 'T', extract(day from occurs), extract(month from occurs), about, made) returning id
  $f$;

  -- ---------- setup (as owner) ----------
  insert into auth.users (id, aud, role, is_anonymous, created_at, updated_at)
  select u, 'authenticated', 'authenticated', true, now(), now() from unnest(array[uA, uB, uG, uE, uH]) u;
  insert into public.circles (name) values ('F') returning id into cF;
  insert into public.circles (name) values ('G') returning id into cG;
  insert into public.persons (display_name, is_admin) values ('Anna', true) returning id into pA;
  insert into public.persons (display_name, is_admin) values ('Gina', true) returning id into pG;
  insert into public.persons (display_name) values ('Ben') returning id into pB;
  insert into public.persons (display_name) values ('Eva') returning id into pE;
  insert into public.persons (display_name) values ('Hugo') returning id into pH;
  insert into public.circle_members values (cF, pA), (cF, pB), (cF, pE), (cG, pG), (cG, pH);
  insert into public.devices (user_id, person_id) values (uA, pA), (uB, pB), (uG, pG), (uE, pE), (uH, pH);
  insert into private.join_links (circle_id, code_hash) values (cF, private.hash_code('K7QM-2XTR-9HBW'));

  -- ---------- rights ----------
  select count(*) into n from unnest(array['private.mail_addresses', 'private.mail_quota', 'private.mail_reminders']) t,
    unnest(array['anon', 'authenticated']) r, unnest(array['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER']) what
  where has_table_privilege(r, t, what);
  perform private.test_check(n = 0, 'rights on addresses, quota or reminders');
  select count(*) into n from unnest(array['INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER']) what
  where has_table_privilege('authenticated', 'public.events', what) or has_table_privilege('anon', 'public.events', what);
  perform private.test_check(n = 0 and not has_table_privilege('anon', 'public.events', 'SELECT'), 'events can be written directly');
  select count(*) into n from pg_class c where c.oid in ('private.mail_addresses'::regclass, 'private.mail_quota'::regclass,
    'private.mail_reminders'::regclass, 'public.events'::regclass) and c.relrowsecurity;
  perform private.test_check(n = 4, 'row security on all four tables');
  select count(*) into n from unnest(array['public.mail_code_new(uuid, text)', 'public.mail_event_addresses(uuid)',
    'public.mail_reminders_take()']) f, unnest(array['anon', 'authenticated']) r where has_function_privilege(r, f, 'EXECUTE');
  perform private.test_check(n = 0, 'a device may call what hands out addresses or codes');
  select count(*) into n from unnest(array['public.mail_mine()', 'public.mail_confirm(text)', 'public.mail_delete(boolean)',
    'public.admin_event_save(uuid, uuid, text, integer, integer, integer, uuid)', 'public.admin_event_delete(uuid)',
    'public.admin_event_announce(uuid)', 'public.admin_invite_mail_allow(text, integer)']) f where has_function_privilege('anon', f, 'EXECUTE');
  perform private.test_check(n = 0, 'anon may call the device functions');
  perform private.test_check(not exists (select 1 from pg_publication_tables where tablename in ('events', 'mail_addresses')), 'live via realtime');

  -- ---------- own address ----------
  perform private.test_check(private.test_try(format('public.mail_code_new(%L, %L)', gen_random_uuid(), 'x@y.de')) = '!unknown person', 'code for nobody');
  perform private.test_check(private.test_try(format('public.mail_code_new(%L, %L)', uB, 'x@y.de' || chr(13) || chr(10) || 'Bcc: z@w.de')) = '!bad address', 'a header in the address');
  perform private.test_check(private.test_try(format('public.mail_code_new(%L, %L)', uB, 'nobody')) = '!bad address', 'no address at all');
  code := public.mail_code_new(uB, '  Ben@Example.ORG ');
  perform private.test_check(code ~ '^\d{6}$', 'six digits, got ' || coalesce(code, 'null'));
  set local role authenticated;
  perform private.test_as(uB);
  j := public.mail_mine();
  perform private.test_check(j ->> 'pending' = 'ben@example.org' and j ->> 'address' is null, 'own pending address ' || j::text);
  perform private.test_check(public.mail_confirm(case when code = '000000' then '111111' else '000000' end) = false, 'a wrong code counts');
  perform private.test_check(public.mail_confirm(substr(code, 1, 3) || ' ' || substr(code, 4)) = true, 'the right code with a space');
  j := public.mail_mine();
  perform private.test_check(j ->> 'address' = 'ben@example.org' and j ->> 'pending' is null, 'confirmed ' || j::text);
  perform private.test_check(public.mail_confirm(code) = false, 'the same code a second time');
  perform private.test_as(uA);
  perform private.test_check(public.mail_mine() is null, 'the admin sees an address of somebody else');
  perform private.test_check(private.test_try('(select count(*) from private.mail_addresses)') like '!permission denied%', 'the table can be read');
  perform private.test_check(private.test_try('(select count(*) from public.admin_people() p where p::text like ''%example%'')') = '0', 'admin_people shows addresses');
  reset role;
  perform private.test_check(private.mail_code_hash(pB, '123456') <> private.mail_code_hash(pE, '123456'), 'the same code works for two people');

  -- a new address keeps the old one until it is confirmed; five wrong tries end a code
  code := public.mail_code_new(uB, 'ben.neu@example.org');
  set local role authenticated;
  perform private.test_as(uB);
  j := public.mail_mine();
  perform private.test_check(j ->> 'address' = 'ben@example.org' and j ->> 'pending' = 'ben.neu@example.org', 'old address kept ' || j::text);
  for i in 1..5 loop perform public.mail_confirm('x'); end loop;
  perform private.test_check(public.mail_confirm(code) = false, 'the right code after five wrong ones');
  perform public.mail_delete(true);
  j := public.mail_mine();
  perform private.test_check(j ->> 'address' = 'ben@example.org' and j ->> 'pending' is null, 'only the pending one removed ' || j::text);
  reset role;
  code := public.mail_code_new(uB, 'ben.neu@example.org');
  update private.mail_addresses set code_expires_at = now() - interval '1 second' where person_id = pB;
  set local role authenticated;
  perform private.test_as(uB);
  perform private.test_check(public.mail_confirm(code) = false, 'a code after 15 minutes');
  reset role;
  perform private.test_check(public.mail_code_new(uB, 'b@example.org') is not null, 'the fourth code today');
  perform private.test_check(public.mail_code_new(uB, 'b@example.org') is not null, 'the fifth code today');
  perform private.test_check(public.mail_code_new(uB, 'b@example.org') is null, 'a sixth code today');
  -- Eva and Anna get confirmed addresses, Hugo too; Gina only a pending one
  foreach s1 in array array['eva', 'anna', 'hugo'] loop
    code := public.mail_code_new(case s1 when 'eva' then uE when 'anna' then uA else uH end, s1 || '@example.org');
    set local role authenticated;
    perform private.test_as(case s1 when 'eva' then uE when 'anna' then uA else uH end);
    perform public.mail_confirm(code);
    reset role;
  end loop;
  perform public.mail_code_new(uG, 'gina@example.org');

  -- ---------- events ----------
  set local role authenticated;
  perform private.test_as(uA);
  ev := public.admin_event_save(null, cF, '  Geburtstag   Ben ', 24, 12, 1990, pB);
  perform private.test_check((select title from public.events where id = ev) = 'Geburtstag Ben', 'title cleaned');
  perform private.test_check(private.test_try(format('public.admin_event_save(null, %L, %L, 31, 4, null, null)', cF, 'x')) like '!%check%', '31 April');
  perform private.test_check(private.test_try(format('public.admin_event_save(null, %L, %L, 29, 2, 2023, null)', cF, 'x')) like '!%check%', '29 February 2023');
  perform private.test_check(private.test_try(format('public.admin_event_save(null, %L, %L, 29, 2, 2024, null)', cF, 'x')) !~ '^!', '29 February 2024');
  perform private.test_check(private.test_try(format('public.admin_event_save(null, %L, %L, 1, 1, null, %L)', cF, 'x', pH)) = '!unknown person', 'a person of another circle');
  perform private.test_check(private.test_try(format('public.admin_event_save(%L, %L, %L, 1, 1, null, null)', ev, cG, 'x')) = '!unknown circle', 'into a circle not run');
  perform private.test_check(private.test_try(format('(insert into public.events (circle_id, title, day, month) values (%L, %L, 1, 1) returning 1)', cF, 'x')) like '!%', 'direct insert');
  perform private.test_check(public.admin_event_announce(ev) = true and public.admin_event_announce(ev) = false, 'announced once');
  perform private.test_as(uB);
  perform private.test_check((select count(*) from public.events where id = ev) = 1, 'a member sees the event');
  perform private.test_check(private.test_try(format('public.admin_event_save(%L, %L, %L, 1, 1, null, null)', ev, cF, 'x')) = '!admin only', 'a member changes it');
  perform private.test_check(private.test_try(format('public.admin_event_delete(%L)', ev)) = '!admin only', 'a member deletes it');
  perform private.test_check(private.test_try(format('(update public.events set title = %L where id = %L returning 1)', 'x', ev)) like '!%', 'direct update');
  perform private.test_as(uG);
  perform private.test_check((select count(*) from public.events where id = ev) = 0, 'a stranger sees the event');
  perform private.test_check(private.test_try(format('public.admin_event_save(%L, %L, %L, 1, 1, null, null)', ev, cG, 'x')) = '!unknown event', 'a stranger moves it');
  perform private.test_check(private.test_try(format('public.admin_event_save(%L, %L, %L, 1, 1, null, null)', ev, cF, 'x')) = '!unknown circle', 'a stranger changes it');
  perform private.test_check(private.test_try(format('public.admin_event_delete(%L)', ev)) = '!unknown circle', 'a stranger deletes it');
  perform private.test_check(private.test_try(format('public.admin_event_announce(%L)', ev)) = '!unknown circle', 'a stranger announces it');
  perform private.test_check(private.test_try(format('public.admin_invite_mail_allow(%L, 1)', 'K7QM-2XTR-9HBW')) = '!invalid link', 'a stranger mails the link');
  perform private.test_as(uB);
  perform private.test_check(private.test_try(format('public.admin_invite_mail_allow(%L, 1)', 'K7QM-2XTR-9HBW')) = '!admin only', 'a member mails the link');
  perform private.test_as(uA);
  perform private.test_check(private.test_try(format('public.admin_invite_mail_allow(%L, 1)', 'K7QM-2XTR-9HBX')) = '!invalid link', 'a wrong link');
  perform private.test_check(private.test_try(format('public.admin_invite_mail_allow(%L, 11)', 'k7qm2xtr9hbw')) = '!bad count', 'eleven at once');
  perform private.test_check(public.admin_invite_mail_allow('k7qm2xtr9hbw', 10) and public.admin_invite_mail_allow('K7QM-2XTR-9HBW', 10)
    and not public.admin_invite_mail_allow('K7QM-2XTR-9HBW', 1), 'twenty a day, not more');
  reset role;
  update private.join_links set closed_at = now() where circle_id = cF;
  set local role authenticated;
  perform private.test_as(uA);
  perform private.test_check(private.test_try(format('public.admin_invite_mail_allow(%L, 1)', 'K7QM-2XTR-9HBW')) = '!invalid link', 'a switched off link');
  reset role;

  -- ---------- when it happens ----------
  perform private.test_check(public.event_next(29, 2, null, '2027-01-01') = '2027-02-28' and public.event_next(29, 2, null, '2028-01-01') = '2028-02-29'
    and public.event_next(24, 12, null, '2026-12-24') = '2026-12-24' and public.event_next(24, 12, null, '2026-12-25') = '2027-12-24'
    and public.event_next(24, 12, 2030, '2026-01-01') = '2030-12-24' and public.event_next(1, 1, 1990, '2026-12-31') = '2027-01-01', 'event_next');

  -- ---------- who gets a mail ----------
  select string_agg(a, ' ' order by a) into s1 from public.mail_event_addresses(ev) a;
  perform private.test_check(s1 = 'anna@example.org eva@example.org', 'announcement about Ben goes to ' || coalesce(s1, 'nobody'));
  delete from public.events;
  perform private.test_new_event(cF, pB, today + 21, now() - interval '30 days');
  perform private.test_new_event(cF, null, today + 7, now() - interval '30 days');
  perform private.test_new_event(cF, pE, today + 20, now() - interval '30 days');
  perform private.test_new_event(cF, null, today + 18, now() - interval '30 days');
  perform private.test_new_event(cF, null, today + 7, now());
  perform private.test_new_event(cG, pH, today + 6, now() - interval '30 days');
  s1 := private.test_take();
  perform private.test_check(s1 = '1:anna@example.org 1:ben@example.org 1:eva@example.org 3:anna@example.org 3:anna@example.org 3:ben@example.org 3:eva@example.org',
    'reminders today: ' || s1);
  perform private.test_check(private.test_take() = '', 'the same reminders a second time');
  select count(*) into n from private.mail_reminders;
  perform private.test_check(n = 4, 'reminders noted: ' || n);
  delete from public.persons where id = pE;
  perform private.test_check(not exists (select 1 from private.mail_addresses where person_id = pE), 'the address of a removed person stays');
  set local role authenticated;
  perform private.test_as(uA);
  perform public.mail_delete();
  perform private.test_check(public.mail_mine() is null, 'own address deleted');
  reset role;

  select count(*), count(*) filter (where not r.ok), coalesce(string_agg(r.what, ' | ') filter (where not r.ok), '')
  into n, k, s1 from private.test_result r;
  raise exception 'RESULT %/% passed %', n - k, n, s1;
end;
$$;
