-- Tests for 020_mail_lang.sql, as one statement that always ends with an exception (so nothing stays):
-- "RESULT n/m passed <failed checks>". Made-up people and addresses only.
do $$
declare
  uA uuid := gen_random_uuid();
  pA uuid; pB uuid; pC uuid;
  n int; k int; s1 text;
begin
  create table private.test_result (what text, ok boolean);
  create function private.test_check(passed boolean, label text) returns void
  language sql set search_path = '' as $f$ insert into private.test_result values (label, coalesce(passed, false)) $f$;

  insert into auth.users (id, aud, role, is_anonymous, created_at, updated_at)
  values (uA, 'authenticated', 'authenticated', true, now(), now());
  insert into public.persons (display_name) values ('Anna') returning id into pA;
  insert into public.persons (display_name, lang) values ('Ben', 'en') returning id into pB;
  insert into public.persons (display_name, lang) values ('Cara', 'en') returning id into pC;
  insert into public.devices (user_id, person_id) values (uA, pA);
  insert into private.mail_addresses (person_id, address) values (pA, 'anna@example.org'), (pB, 'ben@example.org');
  -- Cara has only asked for her address, not confirmed it yet
  insert into private.mail_addresses (person_id, pending, code_hash, code_expires_at)
  values (pC, 'cara@example.org', repeat('a', 64), now() + interval '15 minutes');

  perform private.test_check(not has_function_privilege('anon', 'public.mail_langs(text[])', 'EXECUTE'), 'anon may call mail_langs');
  perform private.test_check(not has_function_privilege('authenticated', 'public.mail_langs(text[])', 'EXECUTE'), 'app users may call mail_langs');
  perform private.test_check(has_function_privilege('service_role', 'public.mail_langs(text[])', 'EXECUTE'), 'the server cannot call mail_langs');

  -- as the server; the checks are written down afterwards as the owner
  set local role service_role;
  select string_agg(m.mail || '=' || m.lang, ' ' order by m.mail collate "C") into s1
  from public.mail_langs(array['anna@example.org', 'ben@example.org', 'cara@example.org', 'nobody@example.org']) m;
  select count(*) into n from public.mail_langs(array[]::text[]);
  select count(*) into k from public.mail_langs(null);
  reset role;
  perform private.test_check(s1 = 'anna@example.org=de ben@example.org=en', 'languages: ' || coalesce(s1, '-'));
  perform private.test_check(n = 0, 'an empty list gave rows: ' || n);
  perform private.test_check(k = 0, 'no list gave rows: ' || k);

  -- as Anna's device
  set local role authenticated;
  perform set_config('request.jwt.claims', json_build_object('sub', uA, 'role', 'authenticated')::text, true);
  begin
    select count(*) into n from public.mail_langs(array['ben@example.org']);
    s1 := 'ok';
  exception when others then
    s1 := sqlstate || ' ' || sqlerrm;
  end;
  reset role;
  perform private.test_check(s1 like '42501%', 'Anna''s device could ask for Ben''s language: ' || s1);

  select count(*), count(*) filter (where not r.ok), coalesce(string_agg(r.what, ' | ') filter (where not r.ok), '')
  into n, k, s1 from private.test_result r;
  raise exception 'RESULT %/% passed %', n - k, n, s1;
end;
$$;
