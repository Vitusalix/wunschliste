-- Tests for 028_feedback_push.sql: once per fresh own ticket, apart from the mail mark.
-- Run the whole file as one statement. It always ends with an error "RESULT x/y passed ..." on purpose,
-- so every test row, table and function in here is rolled back.
-- Cast: Anna is admin, Ben and Eva are in her circle, uZ is signed in without a device.
do $$
declare
  uA uuid := gen_random_uuid(); uB uuid := gen_random_uuid(); uE uuid := gen_random_uuid(); uZ uuid := gen_random_uuid();
  pA uuid; pB uuid; pE uuid; cF uuid; t1 uuid; t2 uuid; t3 uuid;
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
  grant execute on function private.test_check(boolean, text), private.test_as(uuid), private.test_try(text) to authenticated;

  -- ---------- setup (as owner) ----------
  insert into auth.users (id, aud, role, is_anonymous, created_at, updated_at)
  select u, 'authenticated', 'authenticated', true, now(), now() from unnest(array[uA, uB, uE, uZ]) u;
  insert into public.circles (name) values ('F') returning id into cF;
  insert into public.persons (display_name, is_admin) values ('Anna', true) returning id into pA;
  insert into public.persons (display_name) values ('Ben') returning id into pB;
  insert into public.persons (display_name) values ('Eva') returning id into pE;
  insert into public.circle_members values (cF, pA), (cF, pB), (cF, pE);
  insert into public.devices (user_id, person_id) values (uA, pA), (uB, pB), (uE, pE);

  -- ---------- rights ----------
  perform private.test_check(not has_function_privilege('anon', 'public.feedback_push_take(uuid)', 'EXECUTE'), 'anon may take');
  perform private.test_check(has_function_privilege('authenticated', 'public.feedback_push_take(uuid)', 'EXECUTE'),
    'devices cannot take');
  perform private.test_check(not has_column_privilege('authenticated', 'public.feedback', 'pushed_at', 'SELECT')
    and not has_column_privilege('authenticated', 'public.feedback', 'pushed_at', 'UPDATE'), 'devices touch the mark directly');

  -- ---------- tickets ----------
  set local role authenticated;
  perform private.test_as(uB);
  t1 := public.feedback_send('idea', 'Mehr Farben', 'list', 'Pixel', '2026-12-08a', 'de');
  t2 := public.feedback_send('bug', 'Knopf hakt', 'chat', 'Pixel', '2026-12-08a', 'de');
  perform private.test_as(uE);
  t3 := public.feedback_send('annoy', 'Zu langsam', 'help', 'PC', '2026-12-08a', 'de');
  reset role;
  update public.feedback f set created_at = now() - interval '11 minutes' where f.id = t2;
  select count(*) into n from public.feedback f where f.id in (t1, t2, t3) and f.pushed_at is null;
  perform private.test_check(n = 3, 'new tickets start without a push mark: ' || n);

  -- ---------- who may take ----------
  set local role authenticated;
  perform private.test_as(uE);
  perform private.test_check(private.test_try(format('public.feedback_push_take(%L)', t1)) = 'null', 'Eva takes Ben''s ticket');
  perform private.test_as(uA);
  perform private.test_check(private.test_try(format('public.feedback_push_take(%L)', t1)) = 'null', 'Anna, an admin, takes Ben''s ticket');
  perform private.test_as(uZ);
  perform private.test_check(private.test_try(format('public.feedback_push_take(%L)', t1)) = 'null', 'a stranger takes it');
  perform private.test_as(uB);
  perform private.test_check(private.test_try(format('public.feedback_push_take(%L)', gen_random_uuid())) = 'null',
    'a ticket that is not there');
  perform private.test_check(private.test_try(format('public.feedback_push_take(%L)', t2)) = 'null', 'Ben takes his old ticket');
  perform private.test_check(private.test_try(format('public.feedback_push_take(%L)', t1)) = 'idea',
    'Ben cannot take his fresh ticket');
  perform private.test_check(private.test_try(format('public.feedback_push_take(%L)', t1)) = 'null', 'Ben takes it twice');
  reset role;
  select count(*) into n from public.feedback f where f.id = t1 and f.pushed_at is not null;
  select count(*) into k from public.feedback f where f.pushed_at is not null;
  perform private.test_check(n = 1 and k = 1, 'only Ben''s fresh ticket is marked: ' || k);

  -- ---------- the mail keeps its own turn ----------
  set local role authenticated;
  perform private.test_as(uB);
  perform private.test_check(private.test_try(format('public.feedback_mail_take(%L)', t1)) = 'idea',
    'the push took the mail''s turn');
  perform private.test_as(uE);
  perform private.test_check(private.test_try(format('public.feedback_mail_take(%L)', t3)) = 'annoy', 'Eva''s mail');
  perform private.test_check(private.test_try(format('public.feedback_push_take(%L)', t3)) = 'annoy',
    'the mail took the push''s turn');
  reset role;

  select count(*), count(*) filter (where not r.ok), coalesce(string_agg(r.what, ' | ') filter (where not r.ok), '')
  into n, k, s1 from private.test_result r;
  raise exception 'RESULT %/% passed %', n - k, n, s1;
end;
$$;
