-- Tests for 013_join.sql: invitation links for a whole circle.
-- Run the whole file as one statement. It always ends with an error "RESULT x/y passed ..." on purpose,
-- so every test row, table and function in here is rolled back.
-- Cast: Anna runs circle F, Gina runs circle G, Ben is in F. Otto, Ida and Eva are prepared in F: Otto free, Ida with an
-- unopened personal link, Eva signed in. Nina, Nils and others are new and only have an anonymous sign-in.
do $$
declare
  uA uuid := gen_random_uuid(); uB uuid := gen_random_uuid(); uG uuid := gen_random_uuid(); uE uuid := gen_random_uuid();
  uN uuid := gen_random_uuid(); uM uuid := gen_random_uuid(); uO uuid := gen_random_uuid(); uX uuid := gen_random_uuid();
  many uuid[] := array(select gen_random_uuid() from generate_series(1, 16));
  pA uuid; pB uuid; pG uuid; pO uuid; pI uuid; pE uuid; pN uuid; cF uuid; cG uuid;
  h1 text := encode(sha256('ABCD'), 'hex'); -- fingerprints of codes, as a device makes them
  n int; k int; ok boolean; s1 text; s2 text; s3 text; s4 text; r1 uuid; r2 uuid; who uuid; code text; t1 timestamptz; j jsonb;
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
  create function private.test_hash(code text) returns text
  language sql set search_path = '' as $f$ select encode(sha256(convert_to(code, 'UTF8')), 'hex') $f$;
  -- what a call answers, as text: its result, or "!" and the error
  create function private.test_try(what text) returns text
  language plpgsql set search_path = '' as $f$
  declare answer text;
  begin
    execute 'select (' || what || ')::text' into answer;
    return coalesce(answer, 'null');
  exception when others then return '!' || sqlerrm;
  end;
  $f$;
  create function private.test_request(wanted text) returns uuid
  language sql security definer set search_path = '' as $f$ select r.id from private.join_requests r where r.name = wanted $f$;
  -- everything somebody could read of the others
  create function private.test_sees() returns text
  language sql set search_path = '' as $f$
    select concat_ws('/', (select count(*) from public.persons), (select count(*) from public.circles),
      (select count(*) from public.circle_members), (select count(*) from public.wishes), (select count(*) from public.reservations),
      (select count(*) from public.messages), (select count(*) from public.pulses), (select count(*) from public.devices),
      (select count(*) from storage.objects where bucket_id = 'wish-images'))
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

  -- ---------- setup (as owner) ----------
  insert into auth.users (id, aud, role, is_anonymous, created_at, updated_at)
  select u, 'authenticated', 'authenticated', true, now(), now() from unnest(array[uA, uB, uG, uE, uN, uM, uO, uX] || many) u;
  insert into public.circles (name) values ('F') returning id into cF;
  insert into public.circles (name) values ('G') returning id into cG;
  insert into public.persons (display_name, is_admin) values ('Anna', true) returning id into pA;
  insert into public.persons (display_name, is_admin) values ('Gina', true) returning id into pG;
  insert into public.persons (display_name) values ('Ben') returning id into pB;
  insert into public.persons (display_name) values ('Otto') returning id into pO;
  insert into public.persons (display_name) values ('Ida') returning id into pI;
  insert into public.persons (display_name) values ('Eva') returning id into pE;
  insert into public.circle_members values (cF, pA), (cF, pB), (cF, pO), (cF, pI), (cF, pE), (cG, pG);
  insert into public.devices (user_id, person_id) values (uA, pA), (uB, pB), (uG, pG), (uE, pE);
  insert into public.invites (person_id, code_hash) values (pI, private.test_hash('IDA'));
  insert into public.wishes (owner_id, title) values (pA, 'a'), (pB, 'b');
  insert into public.reservations (wish_id, reserved_by) select w.id, pB from public.wishes w where w.owner_id = pA;
  insert into public.messages (list_owner_id, author_id, body) values (pA, pB, 'secret');
  insert into storage.objects (bucket_id, name) values ('wish-images', pA || '/x.jpg');

  -- ---------- rights ----------
  select count(*) into n from unnest(array['private.join_links', 'private.join_requests']) t, unnest(array['anon', 'authenticated']) r,
    unnest(array['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER']) what
  where has_table_privilege(r, t, what);
  perform private.test_check(n = 0, 'rights on links or requests');
  select count(*) into n from pg_class c where c.oid in ('private.join_links'::regclass, 'private.join_requests'::regclass) and c.relrowsecurity;
  perform private.test_check(n = 2, 'no row level security');
  select count(*) into n from pg_proc p where p.pronamespace = 'public'::regnamespace and (p.proname like 'join\_%' or p.proname like 'admin\_join\_%');
  perform private.test_check(n = 9, 'number of functions');
  select count(*) into n from pg_proc p where p.pronamespace = 'public'::regnamespace and (p.proname like 'join\_%' or p.proname like 'admin\_join\_%')
    and (has_function_privilege('anon', p.oid, 'EXECUTE') or not has_function_privilege('authenticated', p.oid, 'EXECUTE') or not p.prosecdef);
  perform private.test_check(n = 0, 'functions open to the wrong people');
  select count(*) into n from pg_proc p, unnest(array['anon', 'authenticated']) r where p.pronamespace = 'private'::regnamespace
    and p.proname in ('pulse_admins', 'person_is_free', 'require_circle', 'is_waiting') and has_function_privilege(r, p.oid, 'EXECUTE');
  perform private.test_check(n = 0, 'helpers open to app users');
  select count(*) into n from pg_publication_tables where tablename in ('join_links', 'join_requests');
  perform private.test_check(n = 0, 'links or requests are live');
  set local role authenticated;

  -- ---------- making a link ----------
  perform private.test_as(uB);
  perform private.test_check(private.test_try(format('public.admin_join_open(%L, %L)', cF, h1)) = '!admin only', 'Ben makes a link');
  perform private.test_check(private.test_try('public.admin_join_list()') = '!admin only', 'Ben reads the requests');
  perform private.test_check(private.test_try(format('public.admin_join_close(%L)', cF)) = '!admin only', 'Ben switches a link off');
  perform private.test_as(uN);
  perform private.test_check(private.test_try(format('public.admin_join_open(%L, %L)', cF, h1)) = '!admin only', 'a stranger makes a link');
  perform private.test_as(uA);
  s1 := private.test_try(format('public.admin_join_open(%L, %L)', cG, h1));
  s2 := private.test_try(format('public.admin_join_open(%L, %L)', gen_random_uuid(), h1));
  s3 := private.test_try(format('public.admin_join_open(null, %L)', h1));
  perform private.test_check(s1 = '!unknown circle' and s1 = s2 and s2 = s3, 'link for a foreign circle: ' || s1);
  perform private.test_check(private.test_try(format('public.admin_join_close(%L)', cG)) = '!unknown circle', 'foreign link switched off');
  perform private.test_check(left(private.test_try(format('public.admin_join_open(%L, %L)', cF, 'ABCD')), 1) = '!', 'a code instead of a fingerprint is stored');
  t1 := public.admin_join_open(cF, h1);
  perform private.test_check(t1 = now() + interval '7 days', 'not seven days');
  perform private.test_check(public.admin_join_open(cF, h1) = t1, 'the same link again is another one');
  j := public.admin_join_list();
  perform private.test_check(jsonb_array_length(j -> 'links') = 1 and j #>> '{links,0,circle}' = cF::text and j #>> '{links,0,used}' = '0'
    and j -> 'requests' = '[]', 'list with a fresh link: ' || j::text);
  perform private.test_check(position(h1 in j::text) = 0, 'the list gives the fingerprint away');

  -- ---------- asking ----------
  perform private.test_pulses(array[pA]);
  perform private.test_as(uN);
  perform private.test_check(public.join_status() = 'none', 'status before asking');
  perform private.test_check(private.test_try($q$public.join_ask('WXYZ', 'Nina')$q$) = '!invalid link', 'wrong code');
  perform private.test_check(private.test_try($q$public.join_ask('', 'Nina')$q$) = '!invalid link', 'no code');
  perform private.test_check(private.test_try($q$public.join_ask(null, 'Nina')$q$) = '!invalid link', 'code null');
  s1 := private.test_try($q$public.join_ask('ABCD', '  ')$q$); s2 := private.test_try($q$public.join_ask('WXYZ', '')$q$);
  s3 := private.test_try($q$public.join_ask('WXYZ', null)$q$); s4 := private.test_try($q$public.join_ask('ABCD', repeat('x', 41))$q$);
  perform private.test_check(s1 = '!bad name' and s1 = s2 and s2 = s3 and s3 = s4, 'names: ' || concat_ws(' ', s1, s2, s3, s4));
  perform private.test_check(private.test_pulses(array[pA, pB, pG]) = '0/0/0', 'a refusal rings');
  perform private.test_check(public.join_ask('ab-cd', E'  Nina \t Maria ') = 'waiting', 'asking');
  perform private.test_check(private.test_pulses(array[pA, pB, pG, pE]) = '1/0/0/0', 'the admin of the circle hears it, nobody else');
  perform private.test_check(public.join_ask('ABCD', 'Nina Two') = 'waiting', 'asking twice');
  perform private.test_check(private.test_pulses(array[pA]) = '0', 'a double tap rings again');
  perform private.test_check(public.join_status() = 'waiting', 'status while waiting');
  perform private.test_check(private.test_sees() = '0/0/0/0/0/0/0/0/0', 'SOMEBODY WAITING SEES SOMETHING: ' || private.test_sees());
  perform private.test_check(private.test_try(format('public.join_finish(%L)', private.test_hash('NINA'))) = '!not accepted', 'in without approval');
  perform private.test_check(left(private.test_try(format('public.save_push(%L, %L, %L)', 'https://fcm.googleapis.com/fcm/send/x', repeat('k', 87), repeat('a', 22))), 1) = '!',
    'push while waiting');
  s1 := private.test_try(format('public.admin_join_accept(%L, null)', private.test_request('Nina Maria')));
  s2 := private.test_try(format('public.admin_join_decline(%L)', private.test_request('Nina Maria')));
  perform private.test_check(s1 = '!admin only' and s2 = '!admin only', 'Nina answers herself');
  ok := false;
  begin insert into public.wishes (owner_id, title) values (pA, 'x'); exception when insufficient_privilege then ok := true; end;
  perform private.test_check(ok, 'writing while waiting');
  reset role;
  perform private.test_check(not exists (select 1 from public.devices where user_id = uN)
    and not exists (select 1 from public.persons where display_name like 'Nina%'), 'a request is already a person');
  select count(*) into n from private.join_requests;
  perform private.test_check(n = 1 and private.test_request('Nina Maria') is not null, 'one request per device, with a tidy name');
  set local role authenticated;

  -- ---------- what the admin sees, and who may answer ----------
  r1 := private.test_request('Nina Maria');
  perform private.test_as(uA);
  j := public.admin_join_list();
  perform private.test_check(j #>> '{requests,0,name}' = 'Nina Maria' and j #>> '{requests,0,circle}' = cF::text and j #> '{requests,0,person}' = 'null'
    and jsonb_array_length(j -> 'requests') = 1, 'list with a request: ' || j::text);
  perform private.test_check(position(uN::text in j::text) = 0, 'the list gives the sign-in away');
  perform private.test_as(uG);
  perform private.test_check(public.admin_join_list() = '{"links": [], "requests": []}', 'the other admin sees them');
  s1 := private.test_try(format('public.admin_join_accept(%L, null)', r1)); s2 := private.test_try(format('public.admin_join_accept(%L, null)', gen_random_uuid()));
  s3 := private.test_try(format('public.admin_join_decline(%L)', r1)); s4 := private.test_try('public.admin_join_accept(null, null)');
  perform private.test_check(s1 = '!unknown request' and s1 = s2 and s2 = s3 and s3 = s4, 'another admin answers: ' || concat_ws(' ', s1, s2, s3, s4));
  perform private.test_as(uB);
  perform private.test_check(private.test_try(format('public.admin_join_accept(%L, null)', r1)) = '!admin only', 'Ben answers');
  -- a person that somebody already is, has a link for, runs things, or is not in this circle
  perform private.test_as(uA);
  s1 := private.test_try(format('public.admin_join_accept(%L, %L)', r1, pE)); s2 := private.test_try(format('public.admin_join_accept(%L, %L)', r1, pI));
  s3 := private.test_try(format('public.admin_join_accept(%L, %L)', r1, pG)); s4 := private.test_try(format('public.admin_join_accept(%L, %L)', r1, gen_random_uuid()));
  perform private.test_check(s1 = '!person taken', 'NINA BECOMES EVA, WHO IS SIGNED IN: ' || s1);
  perform private.test_check(s2 = '!person taken', 'NINA BECOMES IDA, WHO HAS A LINK: ' || s2);
  perform private.test_check(s3 = '!person taken' and s4 = s3, 'Nina becomes somebody of another circle: ' || s3 || s4);
  perform private.test_check(private.test_try(format('public.admin_join_accept(%L, %L)', r1, pA)) = '!person taken', 'NINA BECOMES THE ADMIN');
  reset role;
  insert into public.persons (display_name, is_admin) values ('Free admin', true) returning id into who;
  insert into public.circle_members values (cF, who);
  set local role authenticated;
  perform private.test_check(private.test_try(format('public.admin_join_accept(%L, %L)', r1, who)) = '!person taken', 'NINA BECOMES AN ADMIN NOBODY IS YET');

  -- ---------- accepting a new person ----------
  perform private.test_pulses(array[pA]);
  pN := public.admin_join_accept(r1, null);
  perform private.test_check(pN is not null and public.admin_join_accept(r1, null) = pN and public.admin_join_accept(r1, pN) = pN, 'accepting twice');
  perform private.test_check(private.test_try(format('public.admin_join_accept(%L, %L)', r1, pO)) = '!already answered', 'accepted as somebody else afterwards');
  perform private.test_check(private.test_try(format('public.admin_join_decline(%L)', r1)) = '!already answered', 'declined after accepting');
  reset role;
  select count(*) into n from public.persons where display_name = 'Nina Maria' and not is_admin;
  perform private.test_check(n = 1 and (select count(*) from public.circle_members where person_id = pN) = 1 and exists (select 1 from public.circle_members where person_id = pN and circle_id = cF), 'the new person');
  set local role authenticated;
  perform private.test_check(public.admin_join_list() #>> '{links,0,used}' = '1' and public.admin_join_list() #>> '{requests,0,person}' = pN::text, 'list after accepting');
  perform private.test_as(uN);
  perform private.test_check(public.join_status() = 'accepted' and public.join_ask('ABCD', 'Nina') = 'accepted', 'status after accepting');
  perform private.test_check(private.test_sees() = '0/0/0/0/0/0/0/0/0', 'accepted but not fetched: sees something ' || private.test_sees());
  perform public.join_cancel();
  perform private.test_check(public.join_status() = 'accepted', 'an accepted request can be taken back');
  perform private.test_check(private.test_try('public.join_finish(null)') = '!bad code' and private.test_try($q$public.join_finish('NINA')$q$) = '!bad code', 'a code instead of a fingerprint');
  -- somebody else fetches it
  perform private.test_as(uX);
  perform private.test_check(private.test_try(format('public.join_finish(%L)', private.test_hash('NINA'))) = '!not accepted', 'A STRANGER FETCHES IT');
  perform private.test_as(uB);
  perform private.test_check(private.test_try(format('public.join_finish(%L)', private.test_hash('NINA'))) = '!already here', 'Ben fetches it');
  perform private.test_as(uN);
  perform private.test_pulses(array[pA]);
  perform private.test_check(public.join_finish(private.test_hash('NINA')), 'fetching');
  perform private.test_check(private.test_pulses(array[pA, pB, pG]) = '1/0/0', 'the admin hears about the fetching');
  perform private.test_check(public.join_finish(private.test_hash('NINA')), 'the same once more, after a lost answer');
  perform private.test_check(private.test_try(format('public.join_finish(%L)', private.test_hash('OTHER'))) = '!already here', 'a second code');
  perform private.test_check(public.join_status() = 'here' and private.test_try($q$public.join_ask('ABCD', 'Nina')$q$) = '!already here', 'A SECOND ACCOUNT FROM THE SAME DEVICE');
  perform private.test_check((select count(*) from public.persons) = 7 and (select count(*) from public.wishes) = 2, 'Nina does not see her circle');
  reset role;
  select count(*) into n from private.join_requests;
  select count(*) into k from public.invites where person_id = pN and code_hash = private.test_hash('NINA') and revoked_at is null;
  perform private.test_check(n = 0 and k = 1, 'request gone, code stored as a fingerprint');
  set local role authenticated;
  perform private.test_as(uO); -- a second device of Nina
  perform private.test_check(public.claim_invite('ni-na') = pN, 'the code works like every other');
  reset role;
  delete from public.devices where user_id = uO;
  set local role authenticated;

  -- ---------- accepting as somebody prepared ----------
  perform private.test_as(uM); perform public.join_ask('ABCD', 'Opa');
  perform private.test_as(uO); perform public.join_ask('ABCD', 'Otto');
  r1 := private.test_request('Opa'); r2 := private.test_request('Otto');
  perform private.test_as(uA);
  perform private.test_check(public.admin_join_accept(r1, pO) = pO, 'accepting as Otto');
  perform private.test_check(private.test_try(format('public.admin_join_accept(%L, %L)', r2, pO)) = '!person taken', 'TWO PEOPLE BECOME OTTO');
  -- Anna makes a personal link for Otto before the first one has fetched
  code := public.admin_new_invite(pO);
  perform private.test_as(uM);
  perform private.test_check(not public.join_finish(private.test_hash('OPA')), 'OTTO WITH A PERSONAL LINK IS TAKEN OVER');
  perform private.test_check(public.join_status() = 'none' and private.test_sees() = '0/0/0/0/0/0/0/0/0', 'and the first one is out');
  reset role;
  perform private.test_check(not exists (select 1 from public.devices where person_id = pO)
    and (select count(*) from public.invites where person_id = pO and revoked_at is null) = 1, 'only the personal link is left');
  update public.invites set revoked_at = now() where person_id = pO;
  set local role authenticated;
  perform private.test_as(uA);
  perform private.test_check(public.admin_join_accept(r2, pO) = pO, 'without a link Otto can be taken');
  perform private.test_as(uO);
  perform private.test_check(public.join_finish(private.test_hash('OTTO')), 'Otto fetches');
  perform private.test_check((select string_agg(p.display_name, '' order by p.display_name) from public.persons p where p.id = pO) = 'Otto', 'Otto is Otto');
  -- removed between accepting and fetching
  perform private.test_as(many[1]); perform public.join_ask('ABCD', 'Rita');
  perform private.test_as(uA);
  who := public.admin_join_accept(private.test_request('Rita'), null);
  perform public.admin_remove_person(who);
  perform private.test_as(many[1]);
  perform private.test_check(public.join_status() = 'none' and private.test_try(format('public.join_finish(%L)', private.test_hash('RITA'))) = '!not accepted', 'removed before fetching');

  -- ---------- declining, taking back, correcting the name ----------
  perform private.test_as(many[2]);
  perform public.join_ask('ABCD', 'Dieb');
  perform private.test_as(uA);
  perform public.admin_join_decline(private.test_request('Dieb'));
  perform private.test_check(private.test_try(format('public.admin_join_decline(%L)', private.test_request('Dieb'))) = '', 'declining twice');
  perform private.test_check(private.test_try(format('public.admin_join_accept(%L, null)', private.test_request('Dieb'))) = '!already answered', 'accepting a declined one');
  perform private.test_check(public.admin_join_list() -> 'requests' = '[]', 'a declined one stays in the list');
  perform private.test_as(many[2]);
  perform private.test_pulses(array[pA]);
  perform public.join_cancel();
  perform private.test_check(public.join_status() = 'declined' and public.join_ask('ABCD', 'Dieb') = 'declined', 'a declined device asks again');
  perform private.test_check(private.test_pulses(array[pA]) = '0', 'a declined device rings');
  perform private.test_as(many[3]);
  perform public.join_ask('ABCD', 'Tippfeler');
  r1 := private.test_request('Tippfeler');
  perform private.test_pulses(array[pA]);
  perform public.join_cancel();
  perform private.test_check(public.join_status() = 'none' and private.test_pulses(array[pA, pB]) = '1/0', 'taking back');
  perform public.join_cancel();
  perform private.test_check(private.test_pulses(array[pA]) = '0', 'taking back nothing rings');
  perform public.join_ask('ABCD', 'Tippfehler');
  perform private.test_as(uA);
  perform private.test_check(private.test_try(format('public.admin_join_accept(%L, null)', r1)) = '!unknown request', 'THE ADMIN ACCEPTS A NAME THEY NEVER SAW');

  -- ---------- waiting and then in with a personal link ----------
  code := public.admin_new_invite(pI);
  perform private.test_as(many[3]);
  perform public.claim_invite(code);
  perform private.test_as(uA);
  perform private.test_check(public.admin_join_list() -> 'requests' = '[]', 'somebody who is in is still waiting');
  perform private.test_check(private.test_try(format('public.admin_join_accept(%L, null)', private.test_request('Tippfehler'))) = '!unknown request', 'a second account for somebody who is in');

  -- ---------- switched off, replaced, expired, used up: always the same answer ----------
  perform private.test_as(many[4]);
  perform public.join_ask('ABCD', 'Wanda');
  perform private.test_as(uA);
  perform public.admin_join_open(cF, private.test_hash('EFGH'));
  perform private.test_as(many[5]);
  perform private.test_check(private.test_try($q$public.join_ask('ABCD', 'Zoe')$q$) = '!invalid link', 'a replaced link still works');
  perform private.test_as(many[4]);
  perform private.test_check(public.join_status() = 'waiting', 'who waits has to ask again after a new link');
  perform private.test_check(public.join_ask('EFGH', 'Wanda Neu') = 'waiting' and private.test_request('Wanda') is null and private.test_request('Wanda Neu') is not null, 'another link, a new request');
  perform private.test_as(many[2]);
  perform private.test_check(public.join_ask('EFGH', 'Doch kein Dieb') = 'waiting', 'a new link is a new chance');
  perform private.test_as(uA);
  perform private.test_check(jsonb_array_length(public.admin_join_list() -> 'links') = 1, 'two links for one circle');
  perform public.admin_join_close(cF);
  perform public.admin_join_close(cF);
  perform private.test_check(public.admin_join_list() -> 'links' = '[]', 'a closed link is listed');
  perform private.test_as(many[5]);
  perform private.test_check(private.test_try($q$public.join_ask('EFGH', 'Zoe')$q$) = '!invalid link', 'a closed link still works');
  perform private.test_as(uA);
  perform private.test_check(public.admin_join_accept(private.test_request('Wanda Neu'), null) is not null, 'who waited can be accepted after the link was closed');
  perform public.admin_join_decline(private.test_request('Doch kein Dieb'));
  perform public.admin_join_open(cF, private.test_hash('IJKL'));
  reset role;
  perform private.test_check(exists (select 1 from private.join_links where code_hash = h1), 'a link is cleaned up right after it was closed');
  update private.join_links set expires_at = now() where closed_at is null;
  set local role authenticated;
  perform private.test_check(public.admin_join_list() -> 'links' = '[]', 'an expired link is listed');
  perform private.test_as(many[5]);
  perform private.test_check(private.test_try($q$public.join_ask('IJKL', 'Zoe')$q$) = '!invalid link', 'an expired link still works');
  -- two people of an older link count there and not here
  perform private.test_as(uA);
  perform public.admin_join_open(cF, private.test_hash('YZ22'));
  perform private.test_as(many[15]); perform public.join_ask('YZ22', 'Warter');
  perform private.test_as(many[16]); perform public.join_ask('YZ22', 'Spaeter');
  -- ten: accepted ones and waiting ones count, declined ones do not
  perform private.test_as(uA);
  perform public.admin_join_open(cF, private.test_hash('MNOP'));
  for k in 4..14 loop
    perform private.test_as(many[k]);
    s1 := private.test_try(format('public.join_ask(%L, %L)', 'MNOP', 'P' || k));
    if k = 8 then
      perform private.test_as(uA);
      perform public.admin_join_decline(private.test_request('P8'));
    end if;
    if k > 8 and k < 13 then
      perform private.test_as(uA);
      perform public.admin_join_accept(private.test_request('P' || k), null);
    end if;
  end loop;
  perform private.test_check(s1 = 'waiting', 'the ninth is turned away: ' || s1); -- many[4] is accepted already
  perform private.test_as(uX);
  perform private.test_check(public.join_ask('MNOP', 'Zehn') = 'waiting', 'the tenth is turned away');
  perform private.test_as(uM);
  perform private.test_check(private.test_try($q$public.join_ask('MNOP', 'Elf')$q$) = '!invalid link', 'an eleventh');
  perform private.test_as(uX);
  perform private.test_check(public.join_ask('MNOP', 'Zehn') = 'waiting', 'who waits is turned away when it is full');
  perform public.join_cancel();
  perform private.test_as(uM);
  perform private.test_check(public.join_ask('MNOP', 'Elf') = 'waiting', 'a place that got free');
  perform private.test_as(uA);
  perform public.admin_join_accept(private.test_request('Spaeter'), null);
  perform private.test_check(public.admin_join_list() #>> '{links,0,used}' = '4', 'accepted ones counted wrongly: ' || (public.admin_join_list() #>> '{links,0,used}'));

  -- ---------- two circles ----------
  perform private.test_as(uG);
  perform public.admin_join_open(cG, private.test_hash('QRST'));
  perform private.test_as(uA);
  perform private.test_check(jsonb_array_length(public.admin_join_list() -> 'links') = 1, 'a link of another circle replaced this one, or is listed');
  perform private.test_as(uX);
  perform private.test_pulses(array[pA]);
  perform public.join_ask('QRST', 'Xaver');
  perform private.test_check(private.test_pulses(array[pA, pG, pB]) = '0/1/0', 'the wrong admin hears it');
  perform private.test_as(uA);
  perform private.test_check(private.test_try(format('public.admin_join_accept(%L, null)', private.test_request('Xaver'))) = '!unknown request', 'ANNA LETS SOMEBODY INTO CIRCLE G');
  perform private.test_as(uG);
  reset role;
  insert into public.persons (display_name) values ('Fritz') returning id into who;
  insert into public.circle_members values (cF, who);
  set local role authenticated;
  perform private.test_check(private.test_try(format('public.admin_join_accept(%L, %L)', private.test_request('Xaver'), who)) = '!person taken', 'GINA GIVES AWAY A PERSON OF CIRCLE F');
  perform private.test_as(uA);
  perform public.admin_join_close(cF);
  perform private.test_as(uG);
  perform private.test_check(jsonb_array_length(public.admin_join_list() -> 'links') = 1, 'Anna switched off the link of circle G');

  -- ---------- cleaning up ----------
  reset role;
  delete from private.join_requests where name = 'Spaeter';
  update private.join_links set closed_at = now() - interval '31 days' where circle_id = cF;
  set local role authenticated;
  perform private.test_as(uA);
  perform public.admin_join_open(cF, private.test_hash('UVWX'));
  reset role;
  select count(*) into n from private.join_links where circle_id = cF;
  perform private.test_check(n = 4, 'old links: kept only where somebody waits or has not fetched, found ' || n);
  perform private.test_check(private.test_request('Tippfehler') is null and private.test_request('Wanda Neu') is not null
    and private.test_request('P5') is not null and private.test_request('Warter') is not null, 'the wrong requests were cleaned up');
  delete from auth.users where id = uM;
  perform private.test_check(private.test_request('Elf') is null, 'the request of a deleted sign-in stays');
  delete from public.circles where id = cG;
  perform private.test_check(private.test_request('Xaver') is null, 'the requests of a deleted circle stay');

  select count(*), count(*) filter (where not r.ok), coalesce(string_agg(r.what, ' | ') filter (where not r.ok), '')
  into n, k, s1 from private.test_result r;
  raise exception 'RESULT %/% passed %', n - k, n, s1;
end;
$$;
