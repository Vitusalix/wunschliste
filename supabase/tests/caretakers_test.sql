-- Tests for 025_caretakers.sql, as one statement that always ends with an exception (so nothing stays):
-- "RESULT n/m passed <failed checks>". Made-up people only.
-- Circle F: Anna (admin), Ben, Eva and Kim (a child without a device). Circle G: Anna and Gina. Circle H: Cara and Dora.
-- Circle J: Kim and Ina.
do $$
declare
  uA uuid := gen_random_uuid(); uB uuid := gen_random_uuid(); uC uuid := gen_random_uuid();
  uE uuid := gen_random_uuid(); uG uuid := gen_random_uuid(); uK uuid := gen_random_uuid(); uI uuid := gen_random_uuid();
  pA uuid; pB uuid; pC uuid; pD uuid; pE uuid; pG uuid; pK uuid; pI uuid; cF uuid; cG uuid; cH uuid; cJ uuid;
  w1 uuid; w2 uuid; w3 uuid; w4 uuid; grp uuid := gen_random_uuid();
  fK text; fK2 text; fB text; iK text;
  n int; k int; s1 text; e1 text;
begin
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
  -- 'ok <rows>' or the error
  create function private.test_err(call text) returns text
  language plpgsql set search_path = '' as $f$
  declare r int;
  begin
    execute call;
    get diagnostics r = row_count;
    return 'ok ' || r;
  exception when others then
    return sqlstate || ' ' || sqlerrm;
  end;
  $f$;
  -- as the owner of the database sees it
  create function private.test_wish(wish uuid) returns text
  language sql security definer set search_path = '' as $f$
    select coalesce((select w.title || '|' || w.position || '|' || (w.deleted_at is not null) || '|' || coalesce(w.or_group::text, '-')
      from public.wishes w where w.id = wish), 'gone')
  $f$;
  create function private.test_photo(person uuid) returns text
  language sql security definer set search_path = '' as $f$ select coalesce(photo_path, '-') from public.persons where id = person $f$;
  create function private.test_files(bucket text, folder uuid) returns int
  language sql security definer set search_path = '' as $f$
    select count(*)::int from storage.objects where bucket_id = bucket and name like folder::text || '/%'
  $f$;

  insert into auth.users (id, aud, role, is_anonymous, created_at, updated_at)
  select u, 'authenticated', 'authenticated', true, now(), now() from unnest(array[uA, uB, uC, uE, uG, uK, uI]) u;
  insert into public.circles (name) values ('F') returning id into cF;
  insert into public.circles (name) values ('G') returning id into cG;
  insert into public.circles (name) values ('H') returning id into cH;
  insert into public.circles (name) values ('J') returning id into cJ;
  insert into public.persons (display_name, is_admin) values ('Anna', true) returning id into pA;
  insert into public.persons (display_name) values ('Ben') returning id into pB;
  insert into public.persons (display_name) values ('Cara') returning id into pC;
  insert into public.persons (display_name) values ('Dora') returning id into pD;
  insert into public.persons (display_name) values ('Eva') returning id into pE;
  insert into public.persons (display_name) values ('Gina') returning id into pG;
  insert into public.persons (display_name) values ('Kim') returning id into pK;
  insert into public.persons (display_name) values ('Ina') returning id into pI;
  insert into public.circle_members values (cF, pA), (cF, pB), (cF, pE), (cF, pK), (cG, pA), (cG, pG), (cH, pC), (cH, pD), (cJ, pK), (cJ, pI);
  insert into public.devices (user_id, person_id) values (uA, pA), (uB, pB), (uC, pC), (uE, pE), (uG, pG), (uI, pI);
  fK := pK || '/' || gen_random_uuid() || '.jpg';
  fK2 := pK || '/' || gen_random_uuid() || '.jpg';
  fB := pB || '/' || gen_random_uuid() || '.jpg';
  iK := pK || '/pic.jpg';
  perform set_config('storage.allow_delete_query', 'true', true);

  -- the setup
  perform private.test_check(not has_table_privilege('anon', 'public.caretakers', 'SELECT')
    and has_table_privilege('authenticated', 'public.caretakers', 'SELECT')
    and not has_table_privilege('authenticated', 'public.caretakers', 'INSERT')
    and not has_table_privilege('authenticated', 'public.caretakers', 'UPDATE')
    and not has_table_privilege('authenticated', 'public.caretakers', 'DELETE'), 'wrong table rights on caretakers');
  perform private.test_check(not has_function_privilege('anon', 'public.admin_set_caretaker(uuid, uuid, boolean)', 'EXECUTE')
    and not has_function_privilege('anon', 'public.reorder_wishes(uuid[], uuid)', 'EXECUTE')
    and not has_function_privilege('anon', 'public.set_my_photo(text, uuid)', 'EXECUTE')
    and not has_function_privilege('anon', 'private.cares_for(uuid)', 'EXECUTE')
    and not has_function_privilege('anon', 'private.may_set_photo(uuid)', 'EXECUTE'), 'anon may call a caretaker function');
  perform private.test_check(to_regprocedure('public.reorder_wishes(uuid[])') is null
    and to_regprocedure('public.set_my_photo(text)') is null, 'old functions still there (calls would be ambiguous)');

  set local role authenticated;
  -- who may set caretakers
  perform private.test_as(uB);
  e1 := private.test_err(format('select public.admin_set_caretaker(%L, %L, true)', pK, pB));
  perform private.test_check(e1 like '% admin only', 'Ben (no admin) set a caretaker: ' || e1);
  perform private.test_as(uA);
  perform private.test_pulses(array[pA]);
  for k in 1..8 loop
    e1 := private.test_err(format('select public.admin_set_caretaker(%L, %L, true)', case k
      when 1 then pD when 2 then pA when 3 then pB else pK end, case k
      when 4 then pG when 5 then pK when 6 then pC when 7 then null else pB end));
    perform private.test_check(e1 like case k
      when 1 then '% unknown person' when 2 then '% cannot care for admins' when 3 then '% has own device'
      when 8 then 'ok 1' else '% unknown caretaker' end, format('admin_set_caretaker case %s: %s', k, e1));
  end loop;
  perform public.admin_set_caretaker(pK, pB, true);
  s1 := private.test_pulses(array[pA, pB, pE, pK, pC]);
  perform private.test_check(s1 = '2/2/2/0/0', 'pulses for setting a caretaker twice (Anna/Ben/Eva/Kim/Cara): ' || s1);
  select count(*) into n from public.caretakers;
  perform private.test_check(n = 1, 'Anna sees caretaker rows: ' || n);

  -- who reads the caretakers: whoever sees both people
  perform private.test_as(uB);
  select count(*) into n from public.caretakers where child_id = pK and person_id = pB;
  perform private.test_check(n = 1, 'Ben does not see that he cares for Kim');
  perform private.test_as(uE);
  select count(*) into n from public.caretakers;
  perform private.test_check(n = 1, 'Eva does not see Kim''s caretaker');
  perform private.test_as(uG);
  select count(*) into n from public.caretakers;
  perform private.test_check(n = 0, 'Gina sees caretakers of a child she does not know: ' || n);
  perform private.test_as(uI);
  select count(*) into n from public.caretakers;
  perform private.test_check(n = 0, 'Ina (knows Kim, not Ben) sees Kim''s caretaker: ' || n);
  perform private.test_as(uC);
  select count(*) into n from public.caretakers;
  perform private.test_check(n = 0, 'Cara sees caretakers: ' || n);
  e1 := private.test_err(format('insert into public.caretakers (child_id, person_id) values (%L, %L)', pD, pC));
  perform private.test_check(e1 like '42501%', 'Cara wrote a caretaker row directly: ' || e1);

  -- wishes of the child: the caretaker writes them, nobody else
  perform private.test_as(uB);
  perform private.test_pulses(array[pA]);
  insert into public.wishes (owner_id, title) values (pK, 'K1') returning id into w1;
  s1 := private.test_pulses(array[pA, pB, pE, pK, pC]);
  perform private.test_check(s1 = '1/1/1/1/0', 'pulses for Ben adding Kim''s wish (Anna/Ben/Eva/Kim/Cara): ' || s1);
  insert into public.wishes (owner_id, title) values (pK, 'K2') returning id into w2;
  insert into public.wishes (owner_id, title) values (pK, 'K3') returning id into w3;
  perform private.test_check(private.test_wish(w1) = 'K1|1|false|-' and private.test_wish(w3) = 'K3|3|false|-',
    'Kim''s wishes not in place: ' || private.test_wish(w1) || ' / ' || private.test_wish(w3));
  e1 := private.test_err(format('insert into public.wishes (owner_id, title) values (%L, %L)', pE, 'fake'));
  perform private.test_check(e1 like '42501%', 'Ben added a wish for Eva: ' || e1);
  e1 := private.test_err(format('update public.wishes set title = %L where id = %L', 'K1 new', w1));
  perform private.test_check(e1 = 'ok 1' and private.test_wish(w1) like 'K1 new|%', 'Ben could not change Kim''s wish: ' || e1);
  e1 := private.test_err(format('update public.wishes set or_group = %L where id in (%L, %L)', grp, w2, w3));
  perform private.test_check(e1 = 'ok 2' and private.test_wish(w3) like '%|' || grp, 'Ben could not group Kim''s wishes: ' || e1);
  e1 := private.test_err(format('update public.wishes set owner_id = %L where id = %L', pB, w1));
  perform private.test_check(e1 like '42501%', 'Ben moved Kim''s wish to himself: ' || e1);
  perform private.test_as(uE);
  e1 := private.test_err(format('insert into public.wishes (owner_id, title) values (%L, %L)', pK, 'fake'));
  perform private.test_check(e1 like '42501%', 'Eva added a wish for Kim: ' || e1);
  e1 := private.test_err(format('update public.wishes set title = %L where id = %L', 'x', w2));
  perform private.test_check(e1 = 'ok 0', 'Eva changed Kim''s wish: ' || e1);
  e1 := private.test_err(format('update public.wishes set or_group = %L where id = %L', grp, w2));
  perform private.test_check(e1 = 'ok 0', 'Eva regrouped Kim''s wish: ' || e1);
  e1 := private.test_err(format('select public.delete_wish(%L)', w2));
  perform private.test_check(e1 like '% wish not found', 'Eva deleted Kim''s wish: ' || e1);
  e1 := private.test_err(format('select public.reorder_wishes(array[%L, %L]::uuid[], %L)', w3, w1, pK));
  perform private.test_check(e1 like '% unknown person', 'Eva sorted Kim''s list: ' || e1);
  insert into public.reservations (wish_id, reserved_by) values (w1, pE);

  -- deleting and sorting as the owner would
  perform private.test_as(uB);
  select count(*) into n from public.reservations r where r.wish_id = w1;
  perform private.test_check(n = 1, 'Ben (a giver of Kim) does not see the reservation');
  perform private.test_pulses(array[pA]);
  perform public.delete_wish(w1);
  perform private.test_check(private.test_wish(w1) like '%|true|-', 'a reserved wish of Kim was not only hidden: ' || private.test_wish(w1));
  s1 := private.test_pulses(array[pA, pB, pE, pK, pC]);
  perform private.test_check(s1 = '1/1/1/1/0', 'pulses for Ben deleting Kim''s wish: ' || s1);
  e1 := private.test_err(format('update public.wishes set title = %L where id = %L', 'x', w1));
  perform private.test_check(e1 = 'ok 0', 'Ben changed a hidden wish of Kim: ' || e1);
  e1 := private.test_err(format('select public.delete_wish(%L)', w1));
  perform private.test_check(e1 like '% wish not found', 'Ben deleted a hidden wish of Kim twice: ' || e1);
  perform public.reorder_wishes(array[w3, w2], pK);
  perform private.test_check(private.test_wish(w3) like 'K3|1|%' and private.test_wish(w2) like 'K2|2|%' and private.test_wish(w1) like '%|1|true|-',
    'Ben could not sort Kim''s list: ' || private.test_wish(w3) || ' / ' || private.test_wish(w1));
  insert into public.wishes (owner_id, title) values (pB, 'B1') returning id into w4;
  perform public.reorder_wishes(array[w4]);
  perform public.reorder_wishes(array[w4], pB);
  perform private.test_check(private.test_wish(w4) = 'B1|1|false|-', 'Ben could not sort his own list');
  perform public.delete_wish(w2);
  perform private.test_check(private.test_wish(w2) = 'gone', 'an open wish of Kim was not deleted by Ben');

  -- pictures in the child's folder
  e1 := private.test_err(format('insert into storage.objects (bucket_id, name) values (%L, %L)', 'wish-images', iK));
  perform private.test_check(e1 = 'ok 1', 'Ben cannot put a picture into Kim''s folder: ' || e1);
  perform private.test_as(uE);
  e1 := private.test_err(format('insert into storage.objects (bucket_id, name) values (%L, %L)', 'wish-images', pK || '/eva.jpg'));
  perform private.test_check(e1 <> 'ok 1', 'Eva put a picture into Kim''s folder');
  e1 := private.test_err(format('delete from storage.objects where bucket_id = %L and name = %L', 'wish-images', iK));
  perform private.test_check(private.test_files('wish-images', pK) = 1, 'Eva deleted Kim''s picture: ' || e1);
  perform private.test_as(uB);
  delete from storage.objects where bucket_id = 'wish-images' and name = iK;
  perform private.test_check(private.test_files('wish-images', pK) = 0, 'Ben cannot delete Kim''s picture');

  -- the child's photo: caretaker or admin, nobody else
  e1 := private.test_err(format('insert into storage.objects (bucket_id, name) values (%L, %L)', 'person-photos', fK));
  perform private.test_check(e1 = 'ok 1', 'Ben cannot upload Kim''s photo: ' || e1);
  insert into storage.objects (bucket_id, name) values ('person-photos', fB);
  e1 := private.test_err(format('select public.set_my_photo(%L)', fK));
  s1 := private.test_err(format('select public.set_my_photo(%L, %L)', fB, pK));
  perform private.test_check(e1 like 'P0002%' and s1 like 'P0002%', 'a photo from the wrong folder: ' || e1 || ' / ' || s1);
  perform private.test_pulses(array[pA]);
  perform public.set_my_photo(fK, pK);
  perform private.test_check(private.test_photo(pK) = fK and private.test_photo(pB) = '-', 'Ben could not set Kim''s photo');
  s1 := private.test_pulses(array[pA, pB, pE, pK, pC]);
  perform private.test_check(s1 = '1/1/1/1/0', 'pulses for Kim''s photo: ' || s1);
  perform private.test_as(uE);
  e1 := private.test_err(format('select public.set_my_photo(null, %L)', pK));
  perform private.test_check(e1 like '42501%' and private.test_photo(pK) = fK, 'Eva removed Kim''s photo: ' || e1);
  e1 := private.test_err(format('insert into storage.objects (bucket_id, name) values (%L, %L)', 'person-photos', fK2));
  perform private.test_check(e1 <> 'ok 1', 'Eva uploaded a photo for Kim');
  e1 := private.test_err(format('delete from storage.objects where bucket_id = %L and name = %L', 'person-photos', fK));
  perform private.test_check(private.test_files('person-photos', pK) = 1, 'Eva deleted Kim''s photo file: ' || e1);
  perform private.test_as(uA);
  e1 := private.test_err(format('insert into storage.objects (bucket_id, name) values (%L, %L)', 'person-photos', fK2));
  s1 := private.test_err(format('select public.set_my_photo(%L, %L)', fK2, pK));
  perform private.test_check(e1 = 'ok 1' and s1 = 'ok 1' and private.test_photo(pK) = fK2, 'Anna (admin) cannot set Kim''s photo: ' || e1 || ' / ' || s1);
  e1 := private.test_err(format('select public.set_my_photo(null, %L)', pB));
  perform private.test_check(e1 like '42501%' and private.test_photo(pB) = '-', 'Anna set the photo of Ben, who has a device: ' || e1);
  e1 := private.test_err(format('insert into storage.objects (bucket_id, name) values (%L, %L)', 'person-photos', pB || '/' || gen_random_uuid() || '.jpg'));
  perform private.test_check(e1 <> 'ok 1', 'Anna uploaded into the photo folder of Ben');
  e1 := private.test_err(format('select public.set_my_photo(null, %L)', pD));
  perform private.test_check(e1 like '42501%', 'Anna set the photo of Dora, a stranger: ' || e1);
  perform private.test_as(uG);
  e1 := private.test_err(format('select public.set_my_photo(null, %L)', pK));
  perform private.test_check(e1 like '42501%', 'Gina set Kim''s photo: ' || e1);

  -- Ben leaves circle F: all rights go, and come back when he is in again
  reset role;
  delete from public.circle_members where circle_id = cF and person_id = pB;
  set local role authenticated;
  perform private.test_as(uB);
  e1 := private.test_err(format('insert into public.wishes (owner_id, title) values (%L, %L)', pK, 'late'));
  perform private.test_check(e1 like '42501%', 'Ben still adds wishes for Kim after leaving: ' || e1);
  e1 := private.test_err(format('select public.reorder_wishes(array[%L]::uuid[], %L)', w3, pK));
  s1 := private.test_err(format('select public.set_my_photo(null, %L)', pK));
  perform private.test_check(e1 like '% unknown person' and s1 like '42501%', 'Ben still sorts or sets photos for Kim: ' || e1 || ' / ' || s1);
  e1 := private.test_err(format('insert into storage.objects (bucket_id, name) values (%L, %L)', 'wish-images', iK));
  perform private.test_check(e1 <> 'ok 1', 'Ben still uploads into Kim''s folder');
  select count(*) into n from public.caretakers;
  perform private.test_check(n = 0, 'Ben still sees caretaker rows: ' || n);
  reset role;
  insert into public.circle_members values (cF, pB);
  set local role authenticated;
  perform private.test_as(uB);
  e1 := private.test_err(format('update public.wishes set title = %L where id = %L', 'K3 back', w3));
  perform private.test_check(e1 = 'ok 1', 'Ben''s right did not come back: ' || e1);

  -- Kim gets a device: the caretaker stays, no new ones, the admin no longer sets the photo, Kim sees no reservation
  reset role;
  insert into public.devices (user_id, person_id) values (uK, pK);
  set local role authenticated;
  perform private.test_as(uA);
  e1 := private.test_err(format('select public.admin_set_caretaker(%L, %L, true)', pK, pE));
  perform private.test_check(e1 like '% has own device', 'a caretaker for Kim with a device: ' || e1);
  e1 := private.test_err(format('select public.set_my_photo(null, %L)', pK));
  perform private.test_check(e1 like '42501%', 'Anna sets Kim''s photo although Kim has a device: ' || e1);
  perform private.test_as(uK);
  select count(*) into n from public.wishes where owner_id = pK;
  select count(*) into k from public.reservations;
  perform private.test_check(n = 1 and k = 0, format('Kim sees %s wishes and %s reservations', n, k));
  select count(*) into n from public.caretakers;
  perform private.test_check(n = 1, 'Kim does not see her caretaker');
  perform private.test_as(uB);
  perform private.test_pulses(array[pA]);
  insert into public.wishes (owner_id, title) values (pK, 'K5');
  s1 := private.test_pulses(array[pA, pB, pE, pK, pC]);
  perform private.test_check(s1 = '1/1/1/1/0', 'pulses for Ben adding a wish of Kim with a device: ' || s1);
  -- Ben also gives: what he does to a hidden wish of Kim must not reach Kim
  insert into public.wishes (owner_id, title) values (pK, 'K6') returning id into w2;
  insert into public.reservations (wish_id, reserved_by) values (w2, pB);
  perform public.delete_wish(w2);
  perform private.test_pulses(array[pA]);
  perform public.set_gifted(w2, true);
  s1 := private.test_pulses(array[pA, pB, pE, pK, pC]);
  perform private.test_check(s1 = '1/1/1/0/0', 'pulses for Ben handing over a hidden wish of Kim: ' || s1);

  -- taking the caretaker away
  perform private.test_as(uA);
  perform public.admin_set_caretaker(pK, pB, false);
  perform private.test_as(uB);
  e1 := private.test_err(format('update public.wishes set title = %L where id = %L', 'x', w3));
  s1 := private.test_err(format('select public.delete_wish(%L)', w3));
  perform private.test_check(e1 = 'ok 0' and s1 like '% wish not found', 'Ben still writes after being taken away: ' || e1 || ' / ' || s1);

  reset role;
  select count(*), count(*) filter (where not r.ok), coalesce(string_agg(r.what, ' | ') filter (where not r.ok), '')
  into n, k, s1 from private.test_result r;
  raise exception 'RESULT %/% passed %', n - k, n, s1;
end;
$$;
