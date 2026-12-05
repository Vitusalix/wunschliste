-- Tests for 017_costs.sql: pots and shares, who may see and change them, and what the gifted person could find out.
-- Run the whole file as one statement. It always ends with an error "RESULT x/y passed ..." on purpose,
-- so every test row, table and function in here is rolled back.
-- Cast as in gifts_test.sql: the presents are for Anna. Alma, Ben and Cara are in circle F with her; circle H is
-- Anna, Ben and Dora. Ben buys idea a and reserved Anna's wish W.
do $$
declare
  uA uuid := gen_random_uuid(); uL uuid := gen_random_uuid(); uB uuid := gen_random_uuid();
  uC uuid := gen_random_uuid(); uD uuid := gen_random_uuid();
  pA uuid; pL uuid; pB uuid; pC uuid; pD uuid; cF uuid; cH uuid;
  i1 uuid; i2 uuid; w1 uuid; w2 uuid; t1 uuid; t2 uuid; t3 uuid; nobody uuid := gen_random_uuid();
  n int; k int; s1 text; e1 text; e2 text;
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
  -- what the caller sees: per pot "what:total(payer_in):name=cents+paid,...", e.g. "a:6000:Cara=-,Alma=2000+"
  create function private.test_pots() returns text
  language sql set search_path = '' as $f$
    select coalesce(string_agg(q.line, ' ' order by q.line collate "C"), '') from (
      select coalesce((select g.title from public.gift_list() g where g.id = p.gift_id),
        (select w.title from public.wishes w where w.id = p.wish_id)) || ':' || p.total_cents
        || case when p.payer_in then '' else '(out)' end || ':'
        || coalesce((select string_agg(z.v, ',' order by z.v collate "C") from (
          select coalesce((select x.display_name from public.persons x where x.id = (s->>'person_id')::uuid), '?')
            || '=' || coalesce(s->>'cents', '-') || case when s->>'settled_at' is null then '' else '+' end as v
          from jsonb_array_elements(p.shares) s) z), '') as line
      from public.pot_list() p) q
  $f$;
  create function private.test_err(call text) returns text
  language plpgsql set search_path = '' as $f$
  begin
    execute call;
    return 'ok';
  exception when others then
    return sqlstate || ' ' || sqlerrm;
  end;
  $f$;
  create function private.test_owner_view() returns text
  language sql security definer set search_path = '' as $f$
    select (select count(*) from public.pots) || ' pots ' || (select count(*) from public.shares) || ' shares '
      || coalesce((select string_agg(p.total_cents::text, ',' order by p.total_cents) from public.pots p), '')
  $f$;

  -- ---------- setup (as owner) ----------
  insert into auth.users (id, aud, role, is_anonymous, created_at, updated_at)
  select u, 'authenticated', 'authenticated', true, now(), now() from unnest(array[uA, uL, uB, uC, uD]) u;
  insert into public.circles (name) values ('F') returning id into cF;
  insert into public.circles (name) values ('H') returning id into cH;
  insert into public.persons (display_name, is_admin) values ('Anna', true) returning id into pA;
  insert into public.persons (display_name) values ('Alma') returning id into pL;
  insert into public.persons (display_name) values ('Ben') returning id into pB;
  insert into public.persons (display_name) values ('Cara') returning id into pC;
  insert into public.persons (display_name) values ('Dora') returning id into pD;
  insert into public.circle_members values (cF, pA), (cF, pL), (cF, pB), (cF, pC), (cH, pA), (cH, pB), (cH, pD);
  insert into public.devices (user_id, person_id) values (uA, pA), (uL, pL), (uB, pB), (uC, pC), (uD, pD);
  insert into public.wishes (owner_id, title) values (pA, 'W') returning id into w1;
  insert into public.wishes (owner_id, title) values (pA, 'V') returning id into w2;

  -- ---------- rights ----------
  select count(*) into n from unnest(array['anon', 'authenticated']) r, unnest(array['public.pots', 'public.shares']) t,
    unnest(array['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER']) what
  where has_table_privilege(r, t, what);
  perform private.test_check(n = 0, 'app users have rights on pots or shares');
  select count(*) into n from pg_class where oid in ('public.pots'::regclass, 'public.shares'::regclass) and relrowsecurity;
  perform private.test_check(n = 2, 'pots or shares without row level security');
  select count(*) into n from pg_publication_tables where tablename in ('pots', 'shares');
  perform private.test_check(n = 0, 'pots or shares are live');
  select count(*) into n from pg_proc where proname in ('pot_list', 'pot_set', 'pot_delete', 'share_join', 'share_cents',
    'share_settled', 'sees_pot', 'pot_payer', 'pot_unknown', 'pot_fits', 'drop_pot_of_gift', 'pulse_pots', 'pulse_pot_rows',
    'pulse_share_rows') and has_function_privilege('anon', oid, 'EXECUTE');
  perform private.test_check(n = 0, 'anon may call cost functions');
  select count(*) into n from pg_proc where proname in ('sees_pot', 'pot_payer', 'pot_unknown', 'pot_fits', 'drop_pot_of_gift',
    'pulse_pots', 'pulse_pot_rows', 'pulse_share_rows') and has_function_privilege('authenticated', oid, 'EXECUTE');
  perform private.test_check(n = 0, 'app users may call internal cost functions');
  perform private.test_check(has_function_privilege('authenticated', 'public.pot_list()', 'EXECUTE')
    and has_function_privilege('authenticated', 'public.share_join(uuid, uuid, boolean)', 'EXECUTE'), 'app users cannot call pot_list or share_join');

  -- ---------- Ben gets idea a and wish W; Cara notes idea b ----------
  set local role authenticated;
  perform private.test_as(uB);
  i1 := public.gift_add(cF, pA, 'a');
  perform public.gift_buy(i1, true);
  insert into public.reservations (wish_id, reserved_by) values (w1, pB);
  perform private.test_as(uC);
  i2 := public.gift_add(cF, pA, 'b');
  perform private.test_pulses(array[pA]);

  -- ---------- only the payer opens a pot ----------
  perform private.test_check(private.test_err(format('select public.pot_set(%L, null, 100)', i1)) like 'P0002%', 'Cara opened Ben''s pot');
  perform private.test_check(private.test_err(format('select public.pot_set(%L, null, 100)', i2)) like 'P0002%', 'Cara opened a pot on an idea nobody gets');
  perform private.test_check(private.test_err(format('select public.pot_set(null, %L, 100)', w1)) like 'P0002%', 'Cara opened a pot on Ben''s wish');
  perform private.test_check(private.test_err(format('select public.pot_set(%L, %L, 100)', i1, w1)) like 'P0002%', 'a pot on idea and wish at once');
  perform private.test_check(private.test_pulses(array[pL]) = '0', 'refused calls pulsed');
  perform private.test_as(uB);
  t1 := public.pot_set(i1, null, 6000);
  s1 := private.test_pulses(array[pA, pL, pB, pC, pD]);
  perform private.test_check(s1 = '0/1/1/1/0', 'pulses for a pot on an idea (Anna/Alma/Ben/Cara/Dora): ' || s1);
  t2 := public.pot_set(null, w1, 3000, false);
  s1 := private.test_pulses(array[pA, pL, pB, pC, pD]);
  perform private.test_check(s1 = '0/1/1/1/1', 'pulses for a pot on a wish (Anna/Alma/Ben/Cara/Dora): ' || s1);
  perform private.test_check(public.pot_set(i1, null, 6000) = t1, 'setting again made a second pot');
  perform private.test_pulses(array[pA]);
  perform private.test_check(private.test_err(format('select public.pot_set(%L, null, -1)', i1)) <> 'ok', 'a negative total');

  -- ---------- who sees what ----------
  perform private.test_check(private.test_pots() = 'W:3000(out): a:6000:', 'Ben sees: ' || private.test_pots());
  perform private.test_as(uL);
  perform private.test_check(private.test_pots() = 'W:3000(out): a:6000:', 'Alma sees: ' || private.test_pots());
  perform private.test_as(uD);
  perform private.test_check(private.test_pots() = 'W:3000(out):', 'Dora sees: ' || private.test_pots());
  perform private.test_as(uA);
  select count(*) into n from public.pot_list();
  perform private.test_check(n = 0, 'Anna counts pots: ' || n);

  -- ---------- every call of Anna's on her pots answers like an id that was never there ----------
  for k in 1..9 loop
    e1 := private.test_err(format(case k
      when 1 then 'select public.pot_delete(%1$L)' when 2 then 'select public.share_join(%1$L, %2$L, true)'
      when 3 then 'select public.share_join(%1$L, %2$L, false)' when 4 then 'select public.share_cents(%1$L, %2$L, 5)'
      when 5 then 'select public.share_settled(%1$L, %2$L, true)' when 6 then 'select public.share_join(%1$L, %3$L, true)'
      when 7 then 'select public.share_settled(%1$L, %3$L, true)' when 8 then 'select public.pot_set(%4$L, null, 5)'
      else 'select public.pot_set(null, %5$L, 5)' end, t1, pA, pL, i1, w1));
    e2 := private.test_err(format(case k
      when 1 then 'select public.pot_delete(%1$L)' when 2 then 'select public.share_join(%1$L, %2$L, true)'
      when 3 then 'select public.share_join(%1$L, %2$L, false)' when 4 then 'select public.share_cents(%1$L, %2$L, 5)'
      when 5 then 'select public.share_settled(%1$L, %2$L, true)' when 6 then 'select public.share_join(%1$L, %3$L, true)'
      when 7 then 'select public.share_settled(%1$L, %3$L, true)' when 8 then 'select public.pot_set(%4$L, null, 5)'
      else 'select public.pot_set(null, %5$L, 5)' end, nobody, pA, pL, nobody, nobody));
    perform private.test_check(e1 = e2 and e1 like 'P0002%', format('call %s: Anna on her pot "%s", on nothing "%s"', k, e1, e2));
  end loop;
  e1 := private.test_err(format('select public.share_join(%L, %L, true)', t2, pA));
  perform private.test_check(e1 like 'P0002%', 'Anna joins the pot of her wish: ' || e1);
  perform private.test_check(private.test_pulses(array[pA, pL]) = '0/0', 'Anna''s calls pulsed');
  perform private.test_check(private.test_owner_view() = '2 pots 0 shares 3000,6000', 'Anna''s calls changed pots: ' || private.test_owner_view());

  -- ---------- joining ----------
  perform private.test_as(uC);
  perform public.share_join(t1, pC, true);
  s1 := private.test_pulses(array[pA, pL, pB, pC, pD]);
  perform private.test_check(s1 = '0/1/1/1/0', 'pulses for Cara joining (Anna/Alma/Ben/Cara/Dora): ' || s1);
  perform private.test_check(private.test_err(format('select public.share_join(%L, %L, true)', t1, pL)) like 'P0002%', 'Cara added Alma');
  perform private.test_check(private.test_err(format('select public.share_join(%L, %L, true)', t1, pB)) like 'P0002%', 'Cara added the payer');
  perform private.test_as(uD);
  perform private.test_check(private.test_err(format('select public.share_join(%L, %L, true)', t1, pD)) like 'P0002%', 'Dora joined a pot of circle F');
  perform public.share_join(t2, pD, true);
  perform private.test_as(uB);
  perform public.share_join(t1, pL, true);
  perform private.test_check(private.test_err(format('select public.share_join(%L, %L, true)', t1, pA)) like 'P0002%', 'Ben added Anna');
  perform private.test_check(private.test_err(format('select public.share_join(%L, %L, true)', t1, pD)) like 'P0002%', 'Ben added Dora to circle F');
  perform private.test_check(private.test_err(format('select public.share_join(%L, %L, true)', t1, pB)) like 'P0002%', 'Ben added himself');
  perform private.test_check(private.test_pots() = 'W:3000(out):Dora=- a:6000:Alma=-,Cara=-', 'after joining: ' || private.test_pots());

  -- ---------- amounts ----------
  perform public.share_cents(t1, pC, 2000);
  perform private.test_check(private.test_err(format('select public.share_cents(%L, %L, 5000)', t1, pL)) like 'P0001%', 'fixed amounts above the total');
  perform private.test_check(private.test_err(format('select public.pot_set(%L, null, 1000)', i1)) like 'P0001%', 'total below the fixed amounts');
  perform private.test_check(private.test_err(format('select public.share_cents(%L, %L, 5)', t1, pD)) like 'P0002%', 'amount for someone not in');
  perform private.test_as(uC);
  perform private.test_check(private.test_err(format('select public.share_cents(%L, %L, 5)', t1, pC)) like 'P0002%', 'Cara set her own amount');
  perform private.test_check(private.test_pots() = 'W:3000(out):?=- a:6000:Alma=-,Cara=2000', 'after amounts: ' || private.test_pots());

  -- ---------- paid ----------
  perform public.share_settled(t1, pC, true);
  perform private.test_check(private.test_err(format('select public.share_settled(%L, %L, true)', t1, pL)) like 'P0002%', 'Cara ticked Alma off');
  perform private.test_as(uB);
  perform public.share_settled(t1, pL, true);
  perform public.share_settled(t1, pL, false);
  perform private.test_as(uL);
  perform private.test_check(private.test_pots() = 'W:3000(out):?=- a:6000:Alma=-,Cara=2000+', 'after paying: ' || private.test_pots());
  perform private.test_check(private.test_err(format('select public.pot_delete(%L)', t1)) like 'P0002%', 'Alma deleted Ben''s pot');
  perform public.share_join(t1, pL, false);
  perform private.test_check(private.test_pots() = 'W:3000(out):?=- a:6000:Cara=2000+', 'after Alma left: ' || private.test_pots());

  -- ---------- the deal ends with the idea or the reservation ----------
  perform private.test_pulses(array[pA]);
  perform private.test_as(uB);
  perform public.gift_buy(i1, false);
  s1 := private.test_pulses(array[pA, pL, pB, pC, pD]);
  perform private.test_check(s1 = '0/2/2/2/0', 'pulses for giving idea a back (idea and pot) (Anna/Alma/Ben/Cara/Dora): ' || s1);
  perform private.test_check(private.test_owner_view() = '1 pots 1 shares 3000', 'giving the idea back kept its pot: ' || private.test_owner_view());
  delete from public.reservations where wish_id = w1;
  perform private.test_check(private.test_owner_view() = '0 pots 0 shares ', 'releasing the wish kept its pot: ' || private.test_owner_view());
  s1 := private.test_pulses(array[pA, pL, pB, pC, pD]);
  perform private.test_check(s1 = '0/1/1/1/1', 'pulses for releasing W (Anna/Alma/Ben/Cara/Dora): ' || s1);

  -- ---------- Anna deletes a wish with a pot: the same as without ----------
  insert into public.reservations (wish_id, reserved_by) values (w1, pB), (w2, pB);
  t3 := public.pot_set(null, w2, 4000);
  perform public.share_join(t3, pC, true);
  perform private.test_pulses(array[pA]);
  perform private.test_as(uA);
  e1 := private.test_err(format('select public.delete_wish(%L)', w1));
  s1 := private.test_pulses(array[pA, pL, pB, pC, pD]);
  e2 := private.test_err(format('select public.delete_wish(%L)', w2));
  perform private.test_check(e1 = e2 and e1 = 'ok', 'Anna deletes W "' || e1 || '", V with pot "' || e2 || '"');
  perform private.test_check(private.test_pulses(array[pA, pL, pB, pC, pD]) = s1, 'deleting V with pot pulsed differently from W: ' || s1);
  perform private.test_check(private.test_owner_view() = '1 pots 1 shares 4000', 'deleting the wish touched the pot: ' || private.test_owner_view());

  -- ---------- removing people ----------
  perform private.test_as(uB);
  perform public.gift_buy(i1, true);
  t1 := public.pot_set(i1, null, 500);
  perform private.test_as(uA);
  perform public.admin_remove_person(pC);
  perform private.test_check(private.test_owner_view() = '2 pots 0 shares 500,4000', 'removing Cara kept her shares: ' || private.test_owner_view());
  perform public.admin_remove_person(pB);
  perform private.test_check(private.test_owner_view() = '0 pots 0 shares ', 'removing the payer kept pots: ' || private.test_owner_view());
  reset role;

  select count(*), count(*) filter (where not r.ok), coalesce(string_agg(r.what, ' | ') filter (where not r.ok), '')
  into n, k, s1 from private.test_result r;
  raise exception 'RESULT %/% passed %', n - k, n, s1;
end;
$$;
