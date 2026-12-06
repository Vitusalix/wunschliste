-- Tests for 010_pulses.sql: who gets a live hint, and what the gifted person could find out from it.
-- Run the whole file as one statement. It always ends with an error "RESULT x/y passed ..." on purpose,
-- so every test row, table and function in here is rolled back.
-- Cast: Anna (admin), Ben, Cara, Paul, Pia in circle "F"; Cara and Dora in circle "G"; X is a stranger without a person.
-- Anna is the gifted person in almost every case. "0/1/1/0" means: pulses for Anna, Ben, Cara and Dora.
do $$
declare
  uA uuid := gen_random_uuid(); uB uuid := gen_random_uuid(); uC uuid := gen_random_uuid();
  uD uuid := gen_random_uuid(); uP uuid := gen_random_uuid(); uX uuid := gen_random_uuid();
  pA uuid; pB uuid; pC uuid; pD uuid; pP uuid; pPia uuid; pNew uuid; cF uuid; cG uuid;
  wFree uuid; wTaken uuid; wGift uuid; wPaul uuid; wOpen uuid; wOther uuid; wC uuid; mA uuid; mB uuid;
  n int; ok boolean; s1 text; s2 text; s3 text; freed text; taken text;
  rows_before int;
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
  -- "1/1/0" style summary of the pulses since the last call, in the order of the given people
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
  select u, 'authenticated', 'authenticated', true, now(), now() from unnest(array[uA, uB, uC, uD, uP, uX]) u;
  insert into public.circles (name) values ('F') returning id into cF;
  insert into public.circles (name) values ('G') returning id into cG;
  insert into public.persons (display_name, is_admin) values ('Anna', true) returning id into pA;
  insert into public.persons (display_name) values ('Ben') returning id into pB;
  insert into public.persons (display_name) values ('Cara') returning id into pC;
  insert into public.persons (display_name) values ('Dora') returning id into pD;
  insert into public.persons (display_name) values ('Paul') returning id into pP;
  insert into public.persons (display_name) values ('Pia') returning id into pPia;
  insert into public.circle_members values (cF, pA), (cF, pB), (cF, pC), (cF, pP), (cF, pPia), (cG, pC), (cG, pD);
  insert into public.devices (user_id, person_id) values (uA, pA), (uB, pB), (uC, pC), (uD, pD), (uP, pP);
  insert into public.wishes (owner_id, title) values (pA, 'free') returning id into wFree;
  insert into public.wishes (owner_id, title) values (pA, 'taken') returning id into wTaken;
  insert into public.wishes (owner_id, title) values (pA, 'gift') returning id into wGift;
  insert into public.wishes (owner_id, title) values (pA, 'paul') returning id into wPaul;
  insert into public.wishes (owner_id, title) values (pA, 'open') returning id into wOpen;
  insert into public.wishes (owner_id, title) values (pA, 'other') returning id into wOther;
  insert into public.wishes (owner_id, title) values (pC, 'cara') returning id into wC;

  -- ---------- one row per person ----------
  select count(*) into n from public.persons p where not exists (select 1 from public.pulses x where x.person_id = p.id);
  perform private.test_check(n = 0, 'person without a pulse row');
  select count(*) into n from public.pulses;
  perform private.test_check(n = (select count(*) from public.persons), 'more pulse rows than people');
  perform private.test_check((select a.attname from pg_index i join pg_attribute a on a.attrelid = i.indrelid and a.attnum = i.indkey[0]
    where i.indrelid = 'public.pulses'::regclass and i.indisprimary) = 'id', 'DELETE EVENT WOULD CARRY A PERSON');
  perform private.test_check((select relreplident from pg_class where oid = 'public.pulses'::regclass) = 'd',
    'DELETE EVENT WOULD CARRY THE WHOLE ROW');
  perform private.test_check(exists (select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'pulses'), 'pulses not live');
  perform private.test_check((select relrowsecurity from pg_class where oid = 'public.pulses'::regclass), 'no row level security');

  select count(*) into n from unnest(array['INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER']) what,
    unnest(array['anon', 'authenticated']) r where has_table_privilege(r, 'public.pulses', what);
  perform private.test_check(n = 0, 'rights to write pulses');

  -- ---------- rights on wishes ----------
  perform private.test_check(not has_table_privilege('authenticated', 'public.wishes', 'INSERT'), 'insert right on the whole table');
  select count(*) into n from unnest(array['id', 'created_at', 'updated_at', 'deleted_at', 'gifted_at']) col
  where has_column_privilege('authenticated', 'public.wishes', col, 'INSERT');
  perform private.test_check(n = 0, 'a column may be chosen that must not be');
  perform private.test_check(not has_any_column_privilege('anon', 'public.wishes', 'INSERT'), 'anon may insert wishes');
  -- helper functions belong to the triggers only
  select count(*) into n from unnest(array['private.pulse(uuid[], uuid)', 'private.pulse_wishes()', 'private.pulse_reservations()',
    'private.pulse_messages()', 'private.add_pulse()']) f, unnest(array['anon', 'authenticated']) r
  where has_function_privilege(r, f, 'EXECUTE');
  perform private.test_check(n = 0, 'app users may call pulse functions');

  delete from private.test_pulse;
  set local role authenticated;

  -- ---------- who may read and write pulses ----------
  perform private.test_as(uA);
  select count(*) into n from public.pulses;
  perform private.test_check(n = 1, 'Anna sees other pulse rows');
  select count(*) into n from public.pulses where person_id = pA;
  perform private.test_check(n = 1, 'Anna does not see her own pulse row');
  ok := false;
  begin update public.pulses set changed_at = now(); exception when insufficient_privilege then ok := true; end;
  perform private.test_check(ok, 'pulses can be changed by hand');
  ok := false;
  begin insert into public.pulses (person_id) values (pA); exception when insufficient_privilege then ok := true; end;
  perform private.test_check(ok, 'pulses can be added by hand');
  ok := false;
  begin delete from public.pulses; exception when insufficient_privilege then ok := true; end;
  perform private.test_check(ok, 'pulses can be deleted by hand');
  perform private.test_as(uX);
  select count(*) into n from public.pulses;
  perform private.test_check(n = 0, 'a stranger sees pulse rows');
  reset role;
  set local role anon;
  ok := false;
  begin select count(*) into n from public.pulses; exception when insufficient_privilege then ok := true; end;
  reset role;
  set local role authenticated;
  perform private.test_check(ok, 'anon can read pulses');

  -- ---------- Anna's own changes: one pulse each for her and the givers, none for Dora ----------
  perform private.test_as(uA);
  insert into public.wishes (owner_id, title, url, price, note, image_path, image_paths, favorite)
  values (pA, 'full', 'https://example.org/x', '5 €', 'note', null, '{}', true);
  perform private.test_check(private.test_pulses(array[pA, pB, pC, pD]) = '1/1/1/0', 'pulses for a new wish');
  insert into public.wishes (owner_id, title) values (pA, 'i1'), (pA, 'i2'), (pA, 'i3');
  perform private.test_check(private.test_pulses(array[pA, pB, pC, pD]) = '1/1/1/0', 'pulses for an import');
  update public.wishes set note = 'edited' where id = wOther;
  perform private.test_check(private.test_pulses(array[pA, pB, pC, pD]) = '1/1/1/0', 'pulses for an edit');
  update public.wishes set note = 'nothing' where id = gen_random_uuid();
  perform private.test_check(private.test_pulses(array[pA, pB, pC, pD]) = '0/0/0/0', 'pulses without a change');

  -- ---------- what others do around Anna's list: never a pulse for Anna ----------
  perform private.test_as(uB);
  insert into public.reservations (wish_id, reserved_by) values (wTaken, pB);
  perform private.test_check(private.test_pulses(array[pA, pB, pC, pD]) = '0/1/1/0', 'ANNA NOTICES A RESERVATION');
  insert into public.reservations (wish_id, reserved_by) values (wOther, pB);
  perform private.test_pulses(array[pA]);
  delete from public.reservations where wish_id = wOther;
  perform private.test_check(private.test_pulses(array[pA, pB, pC, pD]) = '0/1/1/0', 'ANNA NOTICES A RELEASE');
  insert into public.messages (list_owner_id, author_id, body, wish_id) values (pA, pB, 'm1', wTaken) returning id into mA;
  perform private.test_check(private.test_pulses(array[pA, pB, pC, pD]) = '0/1/1/0', 'ANNA NOTICES A MESSAGE');
  insert into public.messages (list_owner_id, author_id, body, wish_id, reply_to) values (pA, pB, 'm2', wFree, mA) returning id into mB;
  perform private.test_pulses(array[pA]);
  delete from public.messages where id = mA; -- the reply loses its reference
  s1 := private.test_pulses(array[pA, pB, pC, pD]);
  perform private.test_check(s1 = '0/1/1/0', 'ANNA NOTICES A DELETED MESSAGE ' || s1);
  insert into public.reservations (wish_id, reserved_by) values (wGift, pB);
  perform private.test_pulses(array[pA]);
  perform public.set_gifted(wGift, true);
  perform private.test_check(private.test_pulses(array[pA, pB, pC, pD]) = '0/1/1/0', 'ANNA NOTICES "HANDED OVER"');
  perform public.set_gifted(wGift, false);
  perform private.test_check(private.test_pulses(array[pA, pB, pC, pD]) = '0/1/1/0', 'ANNA NOTICES "HANDED OVER" TAKEN BACK');
  perform public.set_gifted(wGift, true);
  delete from public.reservations where wish_id = wGift;
  s1 := private.test_pulses(array[pA, pD]);
  perform private.test_check(s1 = '0/0', 'ANNA NOTICES THE END OF A GIFT ' || s1);

  -- ---------- other lists: Anna is a giver there and gets her pulse, the owner does not ----------
  insert into public.reservations (wish_id, reserved_by) values (wC, pB);
  perform private.test_check(private.test_pulses(array[pA, pB, pC, pD]) = '1/1/0/1', 'pulses for a reservation on Cara');
  insert into public.messages (list_owner_id, author_id, body) values (pC, pB, 'about Cara');
  -- Since 023 a chat belongs to one circle: Ben and Cara share only F, so Dora (G) hears nothing of it.
  perform private.test_check(private.test_pulses(array[pA, pB, pC, pD]) = '1/1/0/0', 'pulses for the chat about Cara');

  -- ---------- deleting: the same for a free and a reserved wish, seen by Anna ----------
  perform private.test_as(uA);
  perform public.delete_wish(wFree); -- a message refers to it
  freed := private.test_pulses(array[pA]);
  perform public.delete_wish(wTaken);
  taken := private.test_pulses(array[pA]);
  perform private.test_check(freed = '1' and taken = '1', 'ANNA CAN TELL A RESERVED WISH BY ITS PULSES ' || freed || ' ' || taken);
  select count(*) into n from public.wishes where id in (wFree, wTaken);
  perform private.test_check(n = 0, 'Anna still sees deleted wishes');
  perform public.delete_wish(wOther);
  perform private.test_pulses(array[pA]);

  -- ---------- number of a deleted wish: free, reserved and invented must answer the same ----------
  s1 := ''; s2 := ''; s3 := '';
  begin insert into public.wishes (id, owner_id, title) values (wFree, pA, 'again');
  exception when others then s1 := sqlstate || sqlerrm; end;
  begin insert into public.wishes (id, owner_id, title) values (wTaken, pA, 'again');
  exception when others then s2 := sqlstate || sqlerrm; end;
  begin insert into public.wishes (id, owner_id, title) values (gen_random_uuid(), pA, 'again');
  exception when others then s3 := sqlstate || sqlerrm; end;
  perform private.test_check(s1 <> '' and s1 = s2 and s2 = s3, 'ANNA CAN TELL A RESERVED WISH BY ITS NUMBER');
  perform private.test_check(left(s1, 5) = '42501', 'wrong reason for the refusal: ' || s1);
  s1 := ''; s2 := ''; s3 := '';
  begin insert into public.wishes (id, owner_id, title) values (wFree, pA, 'x') on conflict (id) do nothing;
  exception when others then s1 := sqlstate || sqlerrm; end;
  begin insert into public.wishes (id, owner_id, title) values (wTaken, pA, 'x') on conflict (id) do nothing;
  exception when others then s2 := sqlstate || sqlerrm; end;
  perform private.test_check(s1 <> '' and s1 = s2, 'ANNA CAN TELL A RESERVED WISH BY "ON CONFLICT"');
  s1 := ''; s2 := ''; s3 := '';
  begin perform public.delete_wish(wFree); exception when others then s1 := sqlstate || sqlerrm; end;
  begin perform public.delete_wish(wTaken); exception when others then s2 := sqlstate || sqlerrm; end;
  begin perform public.delete_wish(gen_random_uuid()); exception when others then s3 := sqlstate || sqlerrm; end;
  perform private.test_check(s1 <> '' and s1 = s2 and s2 = s3, 'ANNA CAN TELL A RESERVED WISH BY DELETING TWICE');
  s1 := ''; s2 := ''; s3 := '';
  begin insert into public.reservations (wish_id, reserved_by) values (wFree, pA); exception when others then s1 := sqlstate || sqlerrm; end;
  begin insert into public.reservations (wish_id, reserved_by) values (wTaken, pA); exception when others then s2 := sqlstate || sqlerrm; end;
  begin insert into public.reservations (wish_id, reserved_by) values (gen_random_uuid(), pA); exception when others then s3 := sqlstate || sqlerrm; end;
  perform private.test_check(s1 <> '' and s1 = s2 and s2 = s3, 'ANNA CAN TELL A RESERVED WISH BY RESERVING IT');
  ok := false;
  begin insert into public.wishes (owner_id, title, created_at) values (pA, 'x', now()); exception when insufficient_privilege then ok := true; end;
  perform private.test_check(ok, 'the date of a wish can be chosen');
  ok := false;
  begin insert into public.wishes (owner_id, title) values (pB, 'x'); exception when insufficient_privilege then ok := true; end;
  perform private.test_check(ok, 'wish for someone else possible');
  perform private.test_pulses(array[pA]);

  -- ---------- Ben releases the wish Anna has deleted: it goes for good, silently for Anna ----------
  perform private.test_as(uB);
  delete from public.reservations where wish_id = wTaken;
  perform private.test_check(private.test_pulses(array[pA, pD]) = '0/0', 'ANNA NOTICES THE END OF A DELETED WISH');
  select count(*) into n from public.wishes where id = wTaken;
  perform private.test_check(n = 0, 'released deleted wish not cleaned up');

  -- ---------- Anna as admin removes a giver of her own hidden wish, and one who reserved nothing ----------
  perform private.test_as(uP);
  insert into public.reservations (wish_id, reserved_by) values (wPaul, pP), (wOpen, pP);
  insert into public.messages (list_owner_id, author_id, body) values (pA, pP, 'from Paul');
  perform private.test_as(uA);
  perform public.delete_wish(wPaul);
  perform private.test_pulses(array[pA]);
  perform public.admin_remove_person(pP);
  taken := private.test_pulses(array[pA]);
  perform public.admin_remove_person(pPia);
  freed := private.test_pulses(array[pA]);
  perform private.test_check(taken = '0' and freed = '0', 'ANNA NOTICES THAT PAUL HAD RESERVED ' || taken || ' ' || freed);
  reset role;
  select count(*) into n from public.wishes where id = wPaul;
  perform private.test_check(n = 0, 'hidden wish of a removed giver not cleaned up');
  select count(*) into n from public.pulses where person_id in (pP, pPia);
  perform private.test_check(n = 0, 'pulse row of a removed person left over');

  -- ---------- a new person through the app; a change by the server itself ----------
  select count(*) into rows_before from public.pulses;
  set local role authenticated;
  perform private.test_as(uA);
  pNew := public.admin_create_person('Nora', cF);
  reset role;
  select count(*) into n from public.pulses where person_id = pNew;
  perform private.test_check(n = 1 and (select count(*) from public.pulses) = rows_before + 1, 'new person without a pulse row');
  perform private.test_pulses(array[pA]);
  perform set_config('request.jwt.claims', '', true);
  update public.wishes set note = 'server' where owner_id = pA;
  perform private.test_check(private.test_pulses(array[pA, pB, pC, pD]) = '0/1/1/0', 'pulses for a change by the server');
  update public.wishes set owner_id = pB where id = wOpen;
  perform private.test_check(private.test_pulses(array[pA, pB, pC, pD]) = '1/1/1/0', 'pulses for a wish moved to Ben');

  select count(*), count(*) filter (where not r.ok), coalesce(string_agg(r.what, ' | ') filter (where not r.ok), '')
  into n, rows_before, s1 from private.test_result r;
  raise exception 'RESULT %/% passed %', n - rows_before, n, s1;
end;
$$;
