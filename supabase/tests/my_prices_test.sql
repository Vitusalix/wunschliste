-- Tests for 029_my_prices.sql: who may note own prices and budgets, who reads them, pulses, and when a price goes.
-- Run the whole file as one statement. It always ends with an error "RESULT x/y passed ..." on purpose,
-- so every test row, table and function in here is rolled back.
-- Cast: Anna has the list (circle F), Ben and Carl are her givers in F, Hugo is in circle G only,
-- uX is signed in without a device.
do $$
declare
  uA uuid := gen_random_uuid(); uB uuid := gen_random_uuid(); uC uuid := gen_random_uuid(); uH uuid := gen_random_uuid();
  uX uuid := gen_random_uuid();
  pA uuid; pB uuid; pC uuid; pH uuid; cF uuid; cG uuid;
  w1 uuid; w2 uuid; w3 uuid; r1 uuid; r2 uuid; r3 uuid; i1 uuid; i2 uuid;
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
  perform private.test_check(not has_function_privilege('anon', 'public.set_my_price(uuid, uuid, integer)', 'EXECUTE')
    and not has_function_privilege('anon', 'public.set_my_budget(integer, uuid)', 'EXECUTE'), 'anon may set');
  perform private.test_check(has_function_privilege('authenticated', 'public.set_my_price(uuid, uuid, integer)', 'EXECUTE')
    and has_function_privilege('authenticated', 'public.set_my_budget(integer, uuid)', 'EXECUTE'), 'devices cannot set');
  perform private.test_check(not has_function_privilege('authenticated', 'private.drop_my_price_of_gift()', 'EXECUTE'),
    'devices may call the trigger function');
  perform private.test_check(not has_table_privilege('anon', 'public.my_prices', 'SELECT')
    and not has_table_privilege('anon', 'public.my_budget', 'SELECT'), 'anon may read the tables');
  perform private.test_check(has_table_privilege('authenticated', 'public.my_prices', 'SELECT')
    and has_table_privilege('authenticated', 'public.my_budget', 'SELECT'), 'devices cannot read the tables');
  select count(*) into n from unnest(array['public.my_prices', 'public.my_budget']) t, unnest(array['INSERT', 'UPDATE', 'DELETE']) w
  where has_table_privilege('authenticated', t, w);
  perform private.test_check(n = 0, 'devices may write the tables directly: ' || n);
  select count(*) into n from pg_publication_tables where tablename in ('my_prices', 'my_budget');
  perform private.test_check(n = 0, 'the tables are in realtime');

  -- ---------- price refusals ----------
  set local role authenticated;
  perform private.test_as(uB);
  perform private.test_check(private.test_try(format('public.set_my_price(%L, null, 100)', r2)) = '!not your reservation',
    'Ben prices Carl''s reservation');
  perform private.test_check(private.test_try(format('public.set_my_price(%L, null, 100)', gen_random_uuid())) = '!not your reservation',
    'Ben prices a reservation that is not there');
  perform private.test_check(private.test_try(format('public.set_my_price(null, %L, 100)', i2)) = '!not yours',
    'Ben prices an idea nobody gets');
  perform private.test_check(private.test_try('public.set_my_price(null, null, 100)') = '!reservation or gift', 'neither');
  perform private.test_check(private.test_try(format('public.set_my_price(%L, %L, 100)', r1, i1)) = '!reservation or gift', 'both');
  perform private.test_check(private.test_try(format('public.set_my_price(%L, null, -1)', r1)) = '!bad amount', 'a price below 0');
  perform private.test_check(private.test_try(format('public.set_my_price(%L, null, 10000001)', r1)) = '!bad amount',
    'a price above 100000 euros');
  perform private.test_check(private.test_do(format('insert into public.my_prices (person_id, reservation_id, cents) values (%L, %L, 1)',
    pB, r1)) like '!%', 'Ben writes the price table directly');
  perform private.test_as(uC);
  perform private.test_check(private.test_try(format('public.set_my_price(null, %L, 100)', i1)) = '!not yours', 'Carl prices Ben''s idea');
  perform private.test_as(uA);
  perform private.test_check(private.test_try(format('public.set_my_price(%L, null, 100)', r1)) = '!not your reservation',
    'Anna prices a reservation on her own list');
  perform private.test_check(private.test_try(format('public.set_my_price(null, %L, 100)', i1)) = '!not yours',
    'Anna prices an idea for herself');
  perform private.test_as(uH);
  perform private.test_check(private.test_try(format('public.set_my_price(%L, null, 100)', r3)) = '!not your reservation',
    'Hugo prices his reservation on a list he no longer sees');
  perform private.test_as(uX);
  perform private.test_check(private.test_try(format('public.set_my_price(%L, null, 100)', r1)) = '!not your reservation',
    'a stranger without a device prices');
  reset role;
  select count(*) into n from public.my_prices;
  perform private.test_check(n = 0, 'prices after refusals: ' || n);
  select count(*) into n from public.pulses p where p.person_id = any (everyone) and p.changed_at > before;
  perform private.test_check(n = 0, 'pulses after refusals: ' || n);

  -- ---------- prices ----------
  set local role authenticated;
  perform private.test_as(uB);
  perform public.set_my_price(r1, null, 2500);
  perform public.set_my_price(gift => i1, cents => 0);
  reset role;
  select count(*) into n from public.my_prices p where p.person_id = pB;
  perform private.test_check(n = 2, 'Ben priced a wish and an idea: ' || n);
  select count(*) into n from public.pulses p where p.person_id = any (everyone) and p.changed_at > before;
  select count(*) into k from public.pulses p where p.person_id = pB and p.changed_at > before;
  perform private.test_check(n = 1 and k = 1, 'only Ben got a pulse: ' || n);
  set local role authenticated;
  perform private.test_as(uB);
  perform public.set_my_price(reservation => r1, cents => 10000000);
  reset role;
  select count(*) into n from public.my_prices p where p.reservation_id = r1 and p.cents = 10000000;
  select count(*) into k from public.my_prices;
  perform private.test_check(n = 1 and k = 2, 'Ben changed a price, still two rows: ' || k);

  -- ---------- who reads prices ----------
  set local role authenticated;
  perform private.test_as(uB);
  perform private.test_check(private.test_try('(select count(*) from public.my_prices)') = '2', 'Ben reads his prices');
  perform private.test_as(uC);
  perform private.test_check(private.test_try('(select count(*) from public.my_prices)') = '0', 'Carl, another giver, reads them');
  perform private.test_as(uA);
  perform private.test_check(private.test_try('(select count(*) from public.my_prices)') = '0', 'Anna, the gifted one, reads them');
  perform private.test_as(uH);
  perform private.test_check(private.test_try('(select count(*) from public.my_prices)') = '0', 'Hugo reads them');
  perform private.test_as(uX);
  perform private.test_check(private.test_try('(select count(*) from public.my_prices)') = '0', 'a stranger reads them');
  perform private.test_as(uB);
  perform private.test_check(private.test_do('update public.my_prices set cents = 1') like '!%', 'Ben changes a price directly');
  perform private.test_check(private.test_do('delete from public.my_prices') like '!%', 'Ben deletes a price directly');
  perform public.set_my_price(null, i1, null);
  perform public.set_my_price(null, i1, null);
  reset role;
  select count(*) into n from public.my_prices p where p.gift_id = i1;
  select count(*) into k from public.my_prices;
  perform private.test_check(n = 0 and k = 1, 'Ben removed the idea''s price, the rest stays: ' || k);

  -- ---------- a price goes by itself ----------
  set local role authenticated;
  perform private.test_as(uC);
  perform public.set_my_price(r2, null, 700);
  perform private.test_as(uB);
  perform public.set_my_price(null, i1, 1500);
  perform public.set_gifted(w1, true);
  reset role;
  select count(*) into n from public.my_prices p where p.reservation_id = r1;
  perform private.test_check(n = 1, 'handing over keeps the price');
  set local role authenticated;
  perform private.test_as(uB);
  perform public.set_gifted(w1, false);
  perform private.test_do(format('delete from public.reservations where id = %L', r1));
  perform public.gift_buy(i1, false);
  reset role;
  select count(*) into n from public.my_prices p where p.person_id = pB;
  perform private.test_check(n = 0, 'released and given back, Ben''s prices are gone: ' || n);
  set local role authenticated;
  perform private.test_as(uC);
  perform public.gift_buy(i2, true);
  perform public.set_my_price(null, i2, 900);
  reset role;
  update public.gifts set buyer_id = pB where id = i2;
  select count(*) into n from public.my_prices p where p.gift_id = i2;
  perform private.test_check(n = 0, 'a new buyer starts without a price');

  -- ---------- budgets ----------
  update public.pulses set changed_at = now() - interval '1 hour' where person_id = any (everyone);
  set local role authenticated;
  perform private.test_as(uB);
  perform private.test_check(private.test_try(format('public.set_my_budget(100, %L)', pH)) = '!unknown person',
    'Ben sets a budget for Hugo, a stranger');
  perform private.test_check(private.test_try(format('public.set_my_budget(100, %L)', pB)) = '!unknown person',
    'Ben sets a budget for himself');
  perform private.test_check(private.test_try(format('public.set_my_budget(100, %L)', gen_random_uuid())) = '!unknown person',
    'Ben sets a budget for nobody');
  perform private.test_check(private.test_try('public.set_my_budget(-5)') = '!bad amount', 'a budget below 0');
  perform private.test_check(private.test_try('public.set_my_budget(10000001)') = '!bad amount', 'a budget above 100000 euros');
  perform private.test_check(private.test_do(format('insert into public.my_budget (person_id, cents) values (%L, 1)', pB)) like '!%',
    'Ben writes the budget table directly');
  perform private.test_as(uX);
  perform private.test_check(private.test_try('public.set_my_budget(100)') = '!unknown person', 'a stranger without a device sets one');
  reset role;
  select count(*) into n from public.my_budget;
  perform private.test_check(n = 0, 'budgets after refusals: ' || n);
  select count(*) into n from public.pulses p where p.person_id = any (everyone) and p.changed_at > before;
  perform private.test_check(n = 0, 'pulses after budget refusals: ' || n);
  set local role authenticated;
  perform private.test_as(uB);
  perform public.set_my_budget(30000);
  perform public.set_my_budget(5000, pA);
  perform public.set_my_budget(recipient => pA, cents => 6000);
  perform public.set_my_budget(cents => 35000);
  perform private.test_as(uC);
  perform public.set_my_budget(4000, pA);
  reset role;
  select count(*) into n from public.my_budget b where b.person_id = pB;
  select count(*) into k from public.my_budget b
  where b.person_id = pB and ((b.recipient_id is null and b.cents = 35000) or (b.recipient_id = pA and b.cents = 6000));
  perform private.test_check(n = 2 and k = 2, 'Ben has a total and one for Anna, both changed: ' || n);
  select count(*) into n from public.pulses p where p.person_id = any (everyone) and p.changed_at > before;
  select count(*) into k from public.pulses p where p.person_id in (pB, pC) and p.changed_at > before;
  perform private.test_check(n = 2 and k = 2, 'only Ben and Carl got a pulse: ' || n);
  set local role authenticated;
  perform private.test_as(uB);
  perform private.test_check(private.test_try('(select count(*) from public.my_budget)') = '2', 'Ben reads his budgets');
  perform private.test_as(uC);
  perform private.test_check(private.test_try('(select count(*) from public.my_budget)') = '1', 'Carl reads more than his budget');
  perform private.test_as(uA);
  perform private.test_check(private.test_try('(select count(*) from public.my_budget)') = '0', 'Anna reads budgets for her');
  perform private.test_as(uB);
  perform private.test_check(private.test_do('update public.my_budget set cents = 1') like '!%', 'Ben changes a budget directly');
  perform public.set_my_budget(null, pA);
  reset role;
  select count(*) into n from public.my_budget b where b.person_id = pB;
  perform private.test_check(n = 1, 'Ben removed Anna''s budget, the total stays: ' || n);

  -- ---------- leaving the circle ----------
  delete from public.circle_members where circle_id = cF and person_id = pC;
  select count(*) into n from public.my_prices p where p.person_id = pC;
  perform private.test_check(n = 0, 'Carl left the circle, his prices are gone: ' || n);
  select count(*) into n from public.my_budget b where b.person_id = pC;
  perform private.test_check(n = 1, 'Carl left the circle, his budget for Anna stays: ' || n);

  select count(*), count(*) filter (where not r.ok), coalesce(string_agg(r.what, ' | ') filter (where not r.ok), '')
  into n, k, s1 from private.test_result r;
  raise exception 'RESULT %/% passed %', n - k, n, s1;
end;
$$;
