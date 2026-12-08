-- Tests for 027_bought.sql: who may tick "bought", who reads it, pulses, and when the tick goes by itself.
-- Run the whole file as one statement. It always ends with an error "RESULT x/y passed ..." on purpose,
-- so every test row, table and function in here is rolled back.
-- Cast: Anna has the list (circle F), Ben and Carl are her givers in F, Hugo is in circle G only,
-- uX is signed in without a device.
do $$
declare
  uA uuid := gen_random_uuid(); uB uuid := gen_random_uuid(); uC uuid := gen_random_uuid(); uH uuid := gen_random_uuid();
  uX uuid := gen_random_uuid();
  pA uuid; pB uuid; pC uuid; pH uuid; cF uuid; cG uuid;
  w1 uuid; w2 uuid; w3 uuid; r1 uuid; r2 uuid; r3 uuid; i1 uuid; i2 uuid; stamp timestamptz;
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
  select u, 'authenticated', 'authenticated', true, now(), now() from unnest(array[uA, uB, uC, uH, uX]) u;
  insert into public.circles (name) values ('F') returning id into cF;
  insert into public.circles (name) values ('G') returning id into cG;
  insert into public.persons (display_name) values ('Anna') returning id into pA;
  insert into public.persons (display_name) values ('Ben') returning id into pB;
  insert into public.persons (display_name) values ('Carl') returning id into pC;
  insert into public.persons (display_name) values ('Hugo') returning id into pH;
  insert into public.circle_members values (cF, pA), (cF, pB), (cF, pC), (cG, pH);
  insert into public.devices (user_id, person_id) values (uA, pA), (uB, pB), (uC, pC), (uH, pH);
  everyone := array[pA, pB, pC, pH];
  insert into public.wishes (owner_id, title) values (pA, 'W') returning id into w1;
  insert into public.wishes (owner_id, title) values (pA, 'V') returning id into w2;
  insert into public.reservations (wish_id, reserved_by) values (w1, pB) returning id into r1;
  insert into public.reservations (wish_id, reserved_by) values (w2, pC) returning id into r2;
  -- a leftover: Hugo holds a reservation on a list he no longer sees (024 would have freed it)
  insert into public.wishes (owner_id, title) values (pA, 'U') returning id into w3;
  insert into public.reservations (wish_id, reserved_by) values (w3, pH) returning id into r3;
  insert into public.gifts (circle_id, recipient_id, created_by, title, buyer_id) values (cF, pA, pC, 'I', pB) returning id into i1;
  insert into public.gifts (circle_id, recipient_id, created_by, title) values (cF, pA, pC, 'J') returning id into i2;
  update public.pulses set changed_at = now() - interval '1 hour' where person_id = any (everyone);
  before := now() - interval '1 minute';

  -- ---------- rights ----------
  perform private.test_check(not has_function_privilege('anon', 'public.set_bought(uuid, uuid, boolean)', 'EXECUTE'), 'anon may tick');
  perform private.test_check(has_function_privilege('authenticated', 'public.set_bought(uuid, uuid, boolean)', 'EXECUTE'),
    'devices cannot tick');
  perform private.test_check(not has_function_privilege('authenticated', 'private.drop_bought_of_gift()', 'EXECUTE'),
    'devices may call the trigger function');
  perform private.test_check(not has_table_privilege('anon', 'public.bought', 'SELECT'), 'anon may read the table');
  perform private.test_check(has_table_privilege('authenticated', 'public.bought', 'SELECT'), 'devices cannot read the table');
  perform private.test_check(not has_table_privilege('authenticated', 'public.bought', 'INSERT')
    and not has_table_privilege('authenticated', 'public.bought', 'UPDATE')
    and not has_table_privilege('authenticated', 'public.bought', 'DELETE'), 'devices may write the table directly');
  select count(*) into n from pg_publication_tables where tablename = 'bought';
  perform private.test_check(n = 0, 'the table is in realtime');

  -- ---------- refusals ----------
  set local role authenticated;
  perform private.test_as(uB);
  perform private.test_check(private.test_try(format('public.set_bought(%L, null, true)', r2)) = '!not your reservation',
    'Ben ticks Carl''s reservation');
  perform private.test_check(private.test_try(format('public.set_bought(%L, null, true)', gen_random_uuid())) = '!not your reservation',
    'Ben ticks a reservation that is not there');
  perform private.test_check(private.test_try(format('public.set_bought(null, %L, true)', i2)) = '!not yours',
    'Ben ticks an idea nobody gets');
  perform private.test_check(private.test_try('public.set_bought(null, null, true)') = '!reservation or gift', 'neither');
  perform private.test_check(private.test_try(format('public.set_bought(%L, %L, true)', r1, i1)) = '!reservation or gift', 'both');
  perform private.test_check(private.test_try(format('public.set_bought(%L, null, null)', r1)) = '!reservation or gift',
    'neither ticked nor unticked');
  perform private.test_check(private.test_do(format('insert into public.bought (person_id, reservation_id) values (%L, %L)', pB, r1))
    like '!%', 'Ben writes the table directly');
  perform private.test_as(uC);
  perform private.test_check(private.test_try(format('public.set_bought(null, %L, true)', i1)) = '!not yours', 'Carl ticks Ben''s idea');
  perform private.test_as(uA);
  perform private.test_check(private.test_try(format('public.set_bought(%L, null, true)', r1)) = '!not your reservation',
    'Anna ticks a reservation on her own list');
  perform private.test_check(private.test_try(format('public.set_bought(null, %L, true)', i1)) = '!not yours',
    'Anna ticks an idea for herself');
  perform private.test_as(uH);
  perform private.test_check(private.test_try(format('public.set_bought(%L, null, true)', r1)) = '!not your reservation',
    'Hugo ticks a reservation of a stranger');
  perform private.test_check(private.test_try(format('public.set_bought(%L, null, true)', r3)) = '!not your reservation',
    'Hugo ticks his reservation on a list he no longer sees');
  perform private.test_as(uX);
  perform private.test_check(private.test_try(format('public.set_bought(%L, null, true)', r1)) = '!not your reservation',
    'a stranger without a device ticks');
  reset role;
  select count(*) into n from public.bought;
  perform private.test_check(n = 0, 'ticks after refusals: ' || n);
  select count(*) into n from public.pulses p where p.person_id = any (everyone) and p.changed_at > before;
  perform private.test_check(n = 0, 'pulses after refusals: ' || n);

  -- ---------- ticking ----------
  set local role authenticated;
  perform private.test_as(uB);
  perform public.set_bought(r1, null, true);
  perform public.set_bought(gift => i1, bought => true);
  reset role;
  select count(*) into n from public.bought b where b.person_id = pB and (b.reservation_id = r1 or b.gift_id = i1);
  perform private.test_check(n = 2, 'Ben ticked a wish and an idea: ' || n);
  select count(*) into n from public.pulses p where p.person_id = any (everyone) and p.changed_at > before;
  select count(*) into k from public.pulses p where p.person_id = pB and p.changed_at > before;
  perform private.test_check(n = 1 and k = 1, 'only Ben got a pulse: ' || n);
  update public.bought b set bought_at = b.bought_at - interval '1 hour' where b.reservation_id = r1
  returning b.bought_at into stamp;
  set local role authenticated;
  perform private.test_as(uB);
  perform public.set_bought(reservation => r1, bought => true);
  reset role;
  select count(*) into n from public.bought b where b.reservation_id = r1 and b.bought_at = stamp;
  select count(*) into k from public.bought;
  perform private.test_check(n = 1 and k = 2, 'ticking twice keeps the first time: ' || k);

  -- ---------- who reads ----------
  set local role authenticated;
  perform private.test_as(uB);
  perform private.test_check(private.test_try('(select count(*) from public.bought)') = '2', 'Ben reads his ticks');
  perform private.test_as(uC);
  perform private.test_check(private.test_try('(select count(*) from public.bought)') = '0', 'Carl, another giver, reads them');
  perform private.test_as(uA);
  perform private.test_check(private.test_try('(select count(*) from public.bought)') = '0', 'Anna, the gifted one, reads them');
  perform private.test_check(private.test_try(format('public.set_bought(%L, null, false)', r1)) = '!not your reservation',
    'Anna learns from an answer that her wish is reserved');
  perform private.test_as(uH);
  perform private.test_check(private.test_try('(select count(*) from public.bought)') = '0', 'Hugo reads them');
  perform private.test_as(uX);
  perform private.test_check(private.test_try('(select count(*) from public.bought)') = '0', 'a stranger reads them');
  perform private.test_as(uB);
  perform private.test_check(private.test_do('update public.bought set bought_at = now()') like '!%', 'Ben changes it directly');
  perform private.test_check(private.test_do('delete from public.bought') like '!%', 'Ben deletes it directly');
  reset role;

  -- ---------- unticking ----------
  set local role authenticated;
  perform private.test_as(uC);
  perform public.set_bought(r2, null, true);
  perform private.test_as(uB);
  perform public.set_bought(null, i1, false);
  perform public.set_bought(null, i1, false);
  reset role;
  select count(*) into n from public.bought b where b.gift_id = i1;
  select count(*) into k from public.bought;
  perform private.test_check(n = 0 and k = 2, 'Ben unticked the idea, the rest stays: ' || k);

  -- ---------- the tick goes by itself ----------
  set local role authenticated;
  perform private.test_as(uB);
  perform public.set_bought(null, i1, true);
  perform public.set_gifted(w1, true);
  reset role;
  select count(*) into n from public.bought b where b.reservation_id = r1;
  perform private.test_check(n = 1, 'handing over keeps the tick');
  set local role authenticated;
  perform private.test_as(uB);
  perform public.set_gifted(w1, false);
  perform private.test_do(format('delete from public.reservations where id = %L', r1));
  perform public.gift_buy(i1, false);
  reset role;
  select count(*) into n from public.bought b where b.person_id = pB;
  perform private.test_check(n = 0, 'released and given back, Ben''s ticks are gone: ' || n);
  set local role authenticated;
  perform private.test_as(uC);
  perform public.gift_buy(i2, true);
  perform public.set_bought(null, i2, true);
  reset role;
  update public.gifts set buyer_id = pB where id = i2;
  select count(*) into n from public.bought b where b.gift_id = i2;
  perform private.test_check(n = 0, 'a new buyer starts without a tick');
  delete from public.circle_members where circle_id = cF and person_id = pC;
  select count(*) into n from public.bought b where b.person_id = pC;
  perform private.test_check(n = 0, 'Carl left the circle, his ticks are gone: ' || n);

  select count(*), count(*) filter (where not r.ok), coalesce(string_agg(r.what, ' | ') filter (where not r.ok), '')
  into n, k, s1 from private.test_result r;
  raise exception 'RESULT %/% passed %', n - k, n, s1;
end;
$$;
