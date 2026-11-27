-- Access rule tests. Run the whole file as one statement (e.g. Supabase SQL editor or MCP execute_sql).
-- It always ends with an error "RESULT x/y passed ..." on purpose, so every test row is rolled back.
-- Cast: Anna (admin), Ben, Cara in circle "F"; Cara and Dora in circle "G"; X is a stranger without a person.
do $$
declare
  uA uuid := gen_random_uuid(); uB uuid := gen_random_uuid(); uC uuid := gen_random_uuid();
  uD uuid := gen_random_uuid(); uX uuid := gen_random_uuid();
  pA uuid; pB uuid; pC uuid; pD uuid; cF uuid; cG uuid;
  wA1 uuid; wA2 uuid; wB1 uuid; mB uuid;
  n int; ok boolean; code text; claimed uuid;
  total int := 0; fails int := 0; report text := '';
begin
  -- ---------- setup (as owner) ----------
  insert into auth.users (id, aud, role, is_anonymous, created_at, updated_at)
  select u, 'authenticated', 'authenticated', true, now(), now() from unnest(array[uA, uB, uC, uD, uX]) u;
  insert into public.circles (name) values ('F') returning id into cF;
  insert into public.circles (name) values ('G') returning id into cG;
  insert into public.persons (display_name, is_admin) values ('Anna', true) returning id into pA;
  insert into public.persons (display_name) values ('Ben') returning id into pB;
  insert into public.persons (display_name) values ('Cara') returning id into pC;
  insert into public.persons (display_name) values ('Dora') returning id into pD;
  insert into public.circle_members values (cF, pA), (cF, pB), (cF, pC), (cG, pC), (cG, pD);
  insert into public.devices (user_id, person_id) values (uA, pA), (uB, pB), (uC, pC), (uD, pD);
  insert into public.wishes (owner_id, title) values (pA, 'A1') returning id into wA1;
  insert into public.wishes (owner_id, title) values (pA, 'A2') returning id into wA2;
  insert into public.wishes (owner_id, title) values (pB, 'B1') returning id into wB1;

  -- ---------- Ben reserves A1 and writes in Anna's chat; Cara reserves B1 ----------
  set local role authenticated;
  perform set_config('request.jwt.claims', json_build_object('sub', uB, 'role', 'authenticated')::text, true);
  insert into public.reservations (wish_id, reserved_by) values (wA1, pB);
  insert into public.messages (list_owner_id, author_id, body) values (pA, pB, 'Zusammen schenken?');
  select count(*) into n from public.reservations where wish_id = wA1;
  total := total + 1; if n <> 1 then fails := fails + 1; report := report || ' | Ben sees own reservation'; end if;
  select count(*) into n from public.messages where list_owner_id = pA;
  total := total + 1; if n <> 1 then fails := fails + 1; report := report || ' | Ben sees chat on Anna'; end if;
  -- Ben must not change Anna's wish
  update public.wishes set title = 'hacked' where id = wA1;
  perform set_config('request.jwt.claims', json_build_object('sub', uC, 'role', 'authenticated')::text, true);
  insert into public.reservations (wish_id, reserved_by) values (wB1, pC);
  select count(*) into n from public.reservations where wish_id = wA1;
  total := total + 1; if n <> 1 then fails := fails + 1; report := report || ' | Cara sees Ben reservation on Anna'; end if;
  select count(*) into n from public.messages where list_owner_id = pA;
  total := total + 1; if n <> 1 then fails := fails + 1; report := report || ' | Cara sees chat on Anna'; end if;
  -- double reservation of the same wish must fail
  ok := false;
  begin insert into public.reservations (wish_id, reserved_by) values (wA1, pC); exception when others then ok := true; end;
  total := total + 1; if not ok then fails := fails + 1; report := report || ' | double reservation possible'; end if;

  -- ---------- Cara replies about wish A1; references must stay inside the same list ----------
  select id into mB from public.messages where list_owner_id = pA limit 1;
  ok := true;
  begin
    insert into public.messages (list_owner_id, author_id, body, reply_to, wish_id) values (pA, pC, 'Ja!', mB, wA1);
  exception when others then ok := false; end;
  total := total + 1; if not ok then fails := fails + 1; report := report || ' | reply with wish reference fails'; end if;
  ok := false;
  begin insert into public.messages (list_owner_id, author_id, body, reply_to) values (pB, pC, 'x', mB);
  exception when others then ok := true; end;
  total := total + 1; if not ok then fails := fails + 1; report := report || ' | reply into another chat possible'; end if;
  ok := false;
  begin insert into public.messages (list_owner_id, author_id, body, wish_id) values (pA, pC, 'x', wB1);
  exception when others then ok := true; end;
  total := total + 1; if not ok then fails := fails + 1; report := report || ' | wish of another list referenced'; end if;

  -- ---------- push: only known push services, tables never readable by app users ----------
  ok := true;
  begin perform public.save_push('https://fcm.googleapis.com/fcm/send/test-cara', repeat('k', 87), repeat('a', 22));
  exception when others then ok := false; end;
  total := total + 1; if not ok then fails := fails + 1; report := report || ' | push subscription not saved'; end if;
  ok := false;
  begin perform public.save_push('https://fcm.googleapis.com.evil.example/x', repeat('k', 87), repeat('a', 22));
  exception when others then ok := true; end;
  total := total + 1; if not ok then fails := fails + 1; report := report || ' | foreign push host accepted'; end if;
  ok := false;
  begin select count(*) into n from public.push_subscriptions; exception when others then ok := true; end;
  total := total + 1; if not ok then fails := fails + 1; report := report || ' | push subscriptions readable'; end if;
  ok := false;
  begin select count(*) into n from public.push_config; exception when others then ok := true; end;
  total := total + 1; if not ok then fails := fails + 1; report := report || ' | push keys readable'; end if;
  -- Ben cannot remove Cara's subscription (checked at the end)
  perform set_config('request.jwt.claims', json_build_object('sub', uB, 'role', 'authenticated')::text, true);
  perform public.delete_push('https://fcm.googleapis.com/fcm/send/test-cara');
  perform set_config('request.jwt.claims', json_build_object('sub', uC, 'role', 'authenticated')::text, true);

  -- ---------- Anna: the gifted person ----------
  perform set_config('request.jwt.claims', json_build_object('sub', uA, 'role', 'authenticated')::text, true);
  select count(*) into n from public.reservations r join public.wishes w on w.id = r.wish_id where w.owner_id = pA;
  total := total + 1; if n <> 0 then fails := fails + 1; report := report || ' | ANNA SEES RESERVATIONS ON OWN LIST'; end if;
  select count(*) into n from public.reservations where wish_id in (wA1, wA2);
  total := total + 1; if n <> 0 then fails := fails + 1; report := report || ' | ANNA SEES RESERVATION BY ID'; end if;
  select count(*) into n from public.messages where list_owner_id = pA;
  total := total + 1; if n <> 0 then fails := fails + 1; report := report || ' | ANNA SEES OWN CHAT'; end if;
  select count(*) into n from public.wishes where owner_id = pA;
  total := total + 1; if n <> 2 then fails := fails + 1; report := report || ' | Anna sees her 2 wishes'; end if;
  select count(*) into n from public.wishes where id = wA1 and title = 'A1';
  total := total + 1; if n <> 1 then fails := fails + 1; report := report || ' | Ben changed Anna wish'; end if;
  select count(*) into n from public.reservations where wish_id = wB1;
  total := total + 1; if n <> 1 then fails := fails + 1; report := report || ' | Anna sees reservation on Ben'; end if;
  ok := false;
  begin insert into public.reservations (wish_id, reserved_by) values (wA2, pA); exception when others then ok := true; end;
  total := total + 1; if not ok then fails := fails + 1; report := report || ' | ANNA CAN RESERVE OWN WISH'; end if;
  ok := false;
  begin insert into public.messages (list_owner_id, author_id, body) values (pA, pA, 'hi'); exception when others then ok := true; end;
  total := total + 1; if not ok then fails := fails + 1; report := report || ' | ANNA CAN WRITE OWN CHAT'; end if;
  ok := false;
  begin update public.wishes set deleted_at = now() where id = wA2; exception when others then ok := true; end;
  total := total + 1; if not ok then fails := fails + 1; report := report || ' | owner can set deleted_at directly'; end if;
  ok := false;
  begin insert into public.wishes (owner_id, title) values (pB, 'fake for Ben'); exception when others then ok := true; end;
  total := total + 1; if not ok then fails := fails + 1; report := report || ' | Anna can add wish to Ben'; end if;
  -- Anna deletes reserved A1 and free A2
  perform public.delete_wish(wA1);
  perform public.delete_wish(wA2);
  select count(*) into n from public.wishes where owner_id = pA;
  total := total + 1; if n <> 0 then fails := fails + 1; report := report || ' | deleted wishes still visible to Anna'; end if;
  -- admin: new link for Ben
  code := public.admin_new_invite(pB);

  -- ---------- Ben after Anna deleted A1 ----------
  perform set_config('request.jwt.claims', json_build_object('sub', uB, 'role', 'authenticated')::text, true);
  select count(*) into n from public.wishes where id = wA1 and deleted_at is not null;
  total := total + 1; if n <> 1 then fails := fails + 1; report := report || ' | Ben does not see deleted reserved wish'; end if;
  ok := false;
  begin perform public.admin_people(); exception when others then ok := true; end;
  total := total + 1; if not ok then fails := fails + 1; report := report || ' | non-admin can use admin functions'; end if;
  ok := false;
  begin perform public.set_gifted(wB1, true); exception when others then ok := true; end;
  total := total + 1; if not ok then fails := fails + 1; report := report || ' | non-reserver can mark gifted'; end if;
  delete from public.reservations where wish_id = wA1;

  -- ---------- Cara marks B1 as gifted ----------
  perform set_config('request.jwt.claims', json_build_object('sub', uC, 'role', 'authenticated')::text, true);
  perform public.set_gifted(wB1, true);
  delete from public.messages where list_owner_id = pA;
  perform set_config('request.jwt.claims', json_build_object('sub', uB, 'role', 'authenticated')::text, true);
  select count(*) into n from public.wishes where id = wB1;
  total := total + 1; if n <> 0 then fails := fails + 1; report := report || ' | gifted wish still on owner list'; end if;

  -- ---------- Dora (other circle) and stranger ----------
  perform set_config('request.jwt.claims', json_build_object('sub', uD, 'role', 'authenticated')::text, true);
  select count(*) into n from public.persons;
  total := total + 1; if n <> 2 then fails := fails + 1; report := report || ' | Dora sees people outside her circle'; end if;
  select count(*) into n from public.wishes where owner_id in (pA, pB);
  total := total + 1; if n <> 0 then fails := fails + 1; report := report || ' | Dora sees wishes outside her circle'; end if;
  select count(*) into n from public.circles;
  total := total + 1; if n <> 1 then fails := fails + 1; report := report || ' | Dora sees wrong circles'; end if;
  select count(*) into n from public.circle_members;
  total := total + 1; if n <> 2 then fails := fails + 1; report := report || ' | Dora sees wrong circle members'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', uX, 'role', 'authenticated')::text, true);
  select (select count(*) from public.persons) + (select count(*) from public.wishes)
       + (select count(*) from public.reservations) + (select count(*) from public.messages) into n;
  total := total + 1; if n <> 0 then fails := fails + 1; report := report || ' | stranger sees data'; end if;
  ok := false;
  begin perform public.save_push('https://fcm.googleapis.com/fcm/send/test-x', repeat('k', 87), repeat('a', 22));
  exception when others then ok := true; end;
  total := total + 1; if not ok then fails := fails + 1; report := report || ' | stranger can register push'; end if;
  ok := false;
  begin perform public.bootstrap('X', 'X'); exception when others then ok := true; end;
  total := total + 1; if not ok then fails := fails + 1; report := report || ' | bootstrap works twice'; end if;
  -- stranger claims Ben's new link and becomes Ben
  claimed := public.claim_invite(lower(replace(code, '-', '')));
  total := total + 1; if claimed is distinct from pB then fails := fails + 1; report := report || ' | invite claim failed'; end if;
  select count(*) into n from public.persons;
  total := total + 1; if n <> 3 then fails := fails + 1; report := report || ' | claimed device does not see circle'; end if;
  ok := false;
  begin perform public.claim_invite('AAAA-BBBB-CCCC'); exception when others then ok := true; end;
  total := total + 1; if not ok then fails := fails + 1; report := report || ' | fake code accepted'; end if;

  -- ---------- not signed in at all ----------
  reset role;
  set local role anon;
  ok := false;
  begin select count(*) into n from public.wishes; exception when others then ok := true; end;
  total := total + 1; if not ok then fails := fails + 1; report := report || ' | anon can read wishes'; end if;
  reset role;
  select count(*) into n from public.wishes where id = wA1;
  total := total + 1; if n <> 0 then fails := fails + 1; report := report || ' | released deleted wish not cleaned up'; end if;
  select count(*) into n from public.push_subscriptions where person_id = pC;
  total := total + 1; if n <> 1 then fails := fails + 1; report := report || ' | push subscription removed by someone else'; end if;

  raise exception 'RESULT %/% passed%', total - fails, total, report;
end;
$$;
