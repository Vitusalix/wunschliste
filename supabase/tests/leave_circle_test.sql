-- Tests for 024_leave_circle.sql: what becomes free when someone leaves a circle, who sees a reservation pot,
-- and what admin_member_leftovers tells an admin beforehand.
-- Run the whole file as one statement. It always ends with an error "RESULT x/y passed ..." on purpose,
-- so every test row, table and function in here is rolled back.
-- Cast: circle F = Anna (admin), Ben, Cara, Xaver. Circle G = Xaver, Cara, Dora, Gina (admin of G only).
-- Xaver is taken out of F. Afterwards he still shares G with Cara and Dora, but no circle with Anna or Ben.
do $$
declare
  uA uuid := gen_random_uuid(); uB uuid := gen_random_uuid(); uC uuid := gen_random_uuid();
  uD uuid := gen_random_uuid(); uG uuid := gen_random_uuid(); uX uuid := gen_random_uuid();
  pA uuid; pB uuid; pC uuid; pD uuid; pG uuid; pX uuid; cF uuid; cG uuid;
  wA uuid; wB uuid; wC uuid; wD uuid; wC2 uuid; wB2 uuid; wD2 uuid;
  rA uuid; rB uuid; rC uuid; rD uuid; rCB uuid; rCD uuid; rDC uuid;
  gB uuid; gA uuid; gD uuid; gB2 uuid; gA2 uuid;
  p1 uuid; p2 uuid; p3 uuid; p4 uuid; p5 uuid; pX1 uuid; pDC uuid;
  n int; k int; s1 text; j jsonb;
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
  -- Everything about these people that could change, as one text.
  create function private.test_state(people uuid[]) returns text
  language sql security definer set search_path = '' as $f$
    select concat_ws(' / ',
      (select string_agg(r.id::text, ',' order by r.id) from public.reservations r where r.reserved_by = any (people)),
      (select string_agg(g.id || ':' || coalesce(g.buyer_id::text, '-'), ',' order by g.id) from public.gifts g where g.created_by = any (people)),
      (select string_agg(p.id::text, ',' order by p.id) from public.pots p
        where p.gift_id in (select g.id from public.gifts g where g.created_by = any (people))
           or p.reservation_id in (select r.id from public.reservations r where r.reserved_by = any (people))),
      (select string_agg(s.pot_id || ':' || s.person_id, ',' order by s.pot_id, s.person_id) from public.shares s where s.person_id = any (people)),
      (select string_agg(m.circle_id || ':' || m.person_id, ',' order by m.circle_id, m.person_id) from public.circle_members m where m.person_id = any (people)),
      (select string_agg(x.changed_at::text, ',' order by x.person_id) from public.pulses x where x.person_id = any (people)))
  $f$;

  -- ---------- setup (as owner) ----------
  insert into auth.users (id, aud, role, is_anonymous, created_at, updated_at)
  select u, 'authenticated', 'authenticated', true, now(), now() from unnest(array[uA, uB, uC, uD, uG, uX]) u;
  insert into public.circles (name) values ('F') returning id into cF;
  insert into public.circles (name) values ('G') returning id into cG;
  insert into public.persons (display_name, is_admin) values ('Anna', true) returning id into pA;
  insert into public.persons (display_name) values ('Ben') returning id into pB;
  insert into public.persons (display_name) values ('Cara') returning id into pC;
  insert into public.persons (display_name) values ('Dora') returning id into pD;
  insert into public.persons (display_name, is_admin) values ('Gina', true) returning id into pG;
  insert into public.persons (display_name) values ('Xaver') returning id into pX;
  insert into public.circle_members values (cF, pA), (cF, pB), (cF, pC), (cF, pX), (cG, pX), (cG, pC), (cG, pD), (cG, pG);
  insert into public.devices (user_id, person_id) values (uA, pA), (uB, pB), (uC, pC), (uD, pD), (uG, pG), (uX, pX);
  insert into public.wishes (owner_id, title) values (pA, 'A') returning id into wA;
  insert into public.wishes (owner_id, title) values (pB, 'B') returning id into wB;
  insert into public.wishes (owner_id, title) values (pB, 'B2') returning id into wB2;
  insert into public.wishes (owner_id, title) values (pC, 'C') returning id into wC;
  insert into public.wishes (owner_id, title) values (pC, 'C2') returning id into wC2;
  insert into public.wishes (owner_id, title) values (pD, 'D') returning id into wD;
  insert into public.wishes (owner_id, title) values (pD, 'D2') returning id into wD2;
  -- Xaver's reservations: on Anna and Ben (free afterwards), on Cara and Dora (he still sees them)
  insert into public.reservations (wish_id, reserved_by) values (wA, pX) returning id into rA;
  insert into public.reservations (wish_id, reserved_by) values (wB, pX) returning id into rB;
  insert into public.reservations (wish_id, reserved_by) values (wC, pX) returning id into rC;
  insert into public.reservations (wish_id, reserved_by) values (wD, pX) returning id into rD;
  -- Cara's reservations on Ben and Dora, Dora's on Cara
  insert into public.reservations (wish_id, reserved_by) values (wB2, pC) returning id into rCB;
  insert into public.reservations (wish_id, reserved_by) values (wD2, pC) returning id into rCD;
  insert into public.reservations (wish_id, reserved_by) values (wC2, pD) returning id into rDC;
  -- ideas Xaver gets: for Ben and Anna in F (free afterwards), for Dora in G (stays)
  insert into public.gifts (circle_id, recipient_id, created_by, title, buyer_id) values (cF, pB, pC, 'Idee B', pX) returning id into gB;
  insert into public.gifts (circle_id, recipient_id, created_by, title, buyer_id) values (cF, pA, pC, 'Idee A', pX) returning id into gA;
  insert into public.gifts (circle_id, recipient_id, created_by, title, buyer_id) values (cG, pD, pC, 'Idee D', pX) returning id into gD;
  -- ideas Cara gets, with pots Xaver is in
  insert into public.gifts (circle_id, recipient_id, created_by, title, buyer_id) values (cF, pB, pC, 'Idee B2', pC) returning id into gB2;
  insert into public.gifts (circle_id, recipient_id, created_by, title, buyer_id) values (cF, pA, pC, 'Idee A2', pC) returning id into gA2;
  insert into public.pots (gift_id, total_cents) values (gB2, 3000) returning id into p1;           -- Xaver unpaid: goes
  insert into public.pots (reservation_id, total_cents) values (rCB, 3000) returning id into p3;    -- Xaver unpaid: goes
  insert into public.pots (reservation_id, total_cents) values (rCD, 3000) returning id into p4;    -- Xaver unpaid: stays
  insert into public.pots (gift_id, total_cents) values (gA2, 3000) returning id into p5;           -- Xaver unpaid: goes, Anna cannot see it
  insert into public.pots (reservation_id, total_cents) values (rB, 3000) returning id into pX1;    -- Xaver's own pot: goes with rB
  insert into public.pots (reservation_id, total_cents) values (rDC, 3000) returning id into pDC;   -- Dora's pot on Cara's wish
  insert into public.shares (pot_id, person_id) values (p1, pX), (p3, pX), (p4, pX), (p5, pX), (pX1, pA), (pDC, pG);
  -- a paid share of Xaver in another pot in F: stays
  insert into public.gifts (circle_id, recipient_id, created_by, title, buyer_id) values (cF, pB, pA, 'Idee B3', pC) returning id into gB2;
  insert into public.pots (gift_id, total_cents) values (gB2, 1000) returning id into p2;
  insert into public.shares (pot_id, person_id, settled_at, settled_by) values (p2, pX, now(), pC);
  update public.pulses set changed_at = now() - interval '1 hour' where person_id in (pA, pB, pC, pD, pG, pX);

  -- ---------- rights ----------
  perform private.test_check(not has_function_privilege('anon', 'public.admin_member_leftovers(uuid, uuid)', 'EXECUTE'), 'anon may ask');
  perform private.test_check(has_function_privilege('authenticated', 'public.admin_member_leftovers(uuid, uuid)', 'EXECUTE'), 'devices cannot ask');
  select count(*) into n from unnest(array['anon', 'authenticated']) r
  where has_function_privilege(r, 'private.free_after_leaving()', 'EXECUTE');
  perform private.test_check(n = 0, 'app users may call the trigger function');

  -- ---------- who sees a reservation pot: owner AND reserver in a common circle ----------
  set local role authenticated;
  perform private.test_as(uB);
  perform private.test_check(not exists (select 1 from public.pot_list() l where l.id = pDC), 'Ben sees the pot of Dora, whom he does not know');
  perform private.test_check(private.test_try(format('public.share_join(%L, %L, true)', pDC, pB)) = '!pot not found', 'Ben joined the pot of a stranger');
  perform private.test_as(uC);
  perform private.test_check(exists (select 1 from public.pot_list() l where l.id = p3) and exists (select 1 from public.pot_list() l where l.id = p4),
    'Cara does not see her own pots');
  perform private.test_check(not exists (select 1 from public.pot_list() l where l.id = pDC), 'CARA SEES THE POT FOR HER WISH');
  perform private.test_as(uD);
  perform private.test_check(exists (select 1 from public.pot_list() l where l.id = pDC), 'Dora does not see her own pot');
  perform private.test_check(not exists (select 1 from public.pot_list() l where l.id = p4), 'DORA SEES THE POT FOR HER WISH');
  perform private.test_as(uG);
  perform private.test_check(exists (select 1 from public.pot_list() l where l.id = pDC), 'Gina does not see Dora''s pot');
  reset role;

  -- ---------- asking first ----------
  s1 := private.test_state(array[pA, pB, pC, pD, pG, pX]);
  set local role authenticated;
  perform private.test_as(uB);
  perform private.test_check(private.test_try(format('public.admin_member_leftovers(%L, %L)', pX, cF)) = '!admin only', 'Ben may ask');
  perform private.test_as(uG);
  perform private.test_check(private.test_try(format('public.admin_member_leftovers(%L, %L)', pX, cF)) = '!unknown circle', 'Gina asked about F');
  perform private.test_check(private.test_try(format('public.admin_member_leftovers(%L, %L)', pX, gen_random_uuid())) = '!unknown circle', 'a circle that does not exist');
  perform private.test_as(uA);
  perform private.test_check(private.test_try(format('public.admin_member_leftovers(%L, %L)', pD, cF)) = '!unknown person', 'Dora is not in F');
  perform private.test_check(private.test_try(format('public.admin_member_leftovers(%L, %L)', gen_random_uuid(), cF)) = '!unknown person', 'a person that does not exist');
  j := public.admin_member_leftovers(pX, cF);
  perform private.test_check(j = '{"reservations": 1, "ideas": 1, "shares": 2}'::jsonb, 'Anna is told ' || j::text);
  perform private.test_as(uG);
  j := public.admin_member_leftovers(pX, cG);
  -- Gina sees Xaver's reservations on Cara and Dora (free if he left G: he shares nothing with Dora then, F with Cara),
  -- the idea for Dora, and his unpaid share in Cara's pot on Dora's wish.
  perform private.test_check(j = '{"reservations": 1, "ideas": 1, "shares": 1}'::jsonb, 'Gina is told ' || j::text);
  reset role;
  perform private.test_check(private.test_state(array[pA, pB, pC, pD, pG, pX]) = s1, 'asking changed something');

  -- ---------- taking Xaver out of F ----------
  set local role authenticated;
  perform private.test_as(uA);
  perform public.admin_set_member(pX, cF, false);
  reset role;
  perform private.test_check(not exists (select 1 from public.reservations r where r.id in (rA, rB)), 'reservations on Anna and Ben stayed');
  perform private.test_check((select count(*) from public.reservations r where r.id in (rC, rD)) = 2, 'reservations on Cara or Dora went');
  perform private.test_check((select count(*) from public.reservations r where r.id in (rCB, rCD, rDC)) = 3, 'someone else''s reservation went');
  perform private.test_check((select buyer_id from public.gifts where id = gB) is null and (select buyer_id from public.gifts where id = gA) is null,
    'ideas in F still taken by Xaver');
  perform private.test_check((select buyer_id from public.gifts where id = gD) = pX, 'idea in G lost its buyer');
  perform private.test_check(not exists (select 1 from public.pots where id = pX1), 'pot of a freed reservation stayed');
  select string_agg(x.name, ',' order by x.name) into s1
  from (select case s.pot_id when p1 then 'p1' when p2 then 'p2' when p3 then 'p3' when p4 then 'p4' when p5 then 'p5' else '?' end as name
        from public.shares s where s.person_id = pX) x;
  perform private.test_check(s1 = 'p2,p4', 'Xaver''s shares afterwards: ' || coalesce(s1, '-'));
  perform private.test_check(exists (select 1 from public.shares s where s.pot_id = pDC and s.person_id = pG), 'Gina''s share in Dora''s pot went');
  perform private.test_check((select count(*) from public.pots where id in (p1, p2, p3, p4, p5)) = 5, 'a pot of someone else went');

  -- ---------- the circle goes ----------
  delete from public.circles c where c.id = cG;
  perform private.test_check(not exists (select 1 from public.reservations r where r.id in (rC, rD)), 'reservations stayed after G went');
  perform private.test_check(not exists (select 1 from public.reservations r where r.id = rCD), 'Cara still has Dora''s wish');
  perform private.test_check(exists (select 1 from public.reservations r where r.id = rCB), 'Cara lost Ben''s wish');

  select count(*), count(*) filter (where not r.ok), coalesce(string_agg(r.what, ' | ') filter (where not r.ok), '')
  into n, k, s1 from private.test_result r;
  raise exception 'RESULT %/% passed %', n - k, n, s1;
end;
$$;
