-- Tests for 015_or_group.sql: "this or that" wishes, who may group them, and what the grouping could tell the gifted person.
-- Run the whole file as one statement. It always ends with an error "RESULT x/y passed ..." on purpose,
-- so every test row, table and function in here is rolled back.
-- Cast: Anna and Alma do exactly the same; Ben and Cara reserve at Anna's, nobody at Alma's. What the two of them
-- see of their lists has to be the same. Dora is in another circle.
do $$
declare
  uA uuid := gen_random_uuid(); uL uuid := gen_random_uuid(); uB uuid := gen_random_uuid();
  uC uuid := gen_random_uuid(); uD uuid := gen_random_uuid();
  pA uuid; pL uuid; pB uuid; pC uuid; pD uuid; cF uuid; cG uuid;
  g uuid := gen_random_uuid(); h uuid := gen_random_uuid(); gB uuid := gen_random_uuid();
  n int; k int; ok boolean; s1 text; s2 text; owner uuid;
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
  -- what the caller gets to see of a list with its groups, e.g. "a:1 b:1 c:-"; groups numbered by first appearance
  create function private.test_groups(owner uuid) returns text
  language sql set search_path = '' as $f$
    select coalesce(string_agg(v.title || ':' || coalesce(v.nr::text, '-'), ' ' order by v.position), '')
    from (
      select w.title, w.position, case when w.or_group is null then null
        else dense_rank() over (order by (select min(o.position) from public.wishes o where o.owner_id = w.owner_id and o.or_group = w.or_group)) end as nr
      from public.wishes w where w.owner_id = owner
    ) v
  $f$;
  create function private.test_id(owner uuid, name text) returns uuid
  language sql security definer set search_path = '' as $f$
    select w.id from public.wishes w where w.owner_id = owner and w.title = name
  $f$;
  create function private.test_group_of(wish uuid) returns uuid
  language sql security definer set search_path = '' as $f$ select w.or_group from public.wishes w where w.id = wish $f$;

  -- ---------- setup (as owner) ----------
  insert into auth.users (id, aud, role, is_anonymous, created_at, updated_at)
  select u, 'authenticated', 'authenticated', true, now(), now() from unnest(array[uA, uL, uB, uC, uD]) u;
  insert into public.circles (name) values ('F') returning id into cF;
  insert into public.circles (name) values ('G') returning id into cG;
  insert into public.persons (display_name, is_admin) values ('Anna', true) returning id into pA;
  insert into public.persons (display_name) values ('Alma') returning id into pL;
  insert into public.persons (display_name) values ('Ben') returning id into pB;
  insert into public.persons (display_name) values ('Cara') returning id into pC;
  insert into public.persons (display_name) values ('Dora') returning id into pD;
  insert into public.circle_members values (cF, pA), (cF, pL), (cF, pB), (cF, pC), (cG, pD);
  insert into public.devices (user_id, person_id) values (uA, pA), (uL, pL), (uB, pB), (uC, pC), (uD, pD);

  -- ---------- rights ----------
  perform private.test_check(has_column_privilege('authenticated', 'public.wishes', 'or_group', 'INSERT')
    and has_column_privilege('authenticated', 'public.wishes', 'or_group', 'UPDATE'), 'owner cannot set or_group');
  perform private.test_check(not has_column_privilege('anon', 'public.wishes', 'or_group', 'UPDATE')
    and not has_column_privilege('anon', 'public.wishes', 'or_group', 'INSERT'), 'anon can set or_group');
  perform private.test_check(not has_function_privilege('authenticated', 'private.check_or_group()', 'EXECUTE')
    and not has_function_privilege('anon', 'private.check_or_group()', 'EXECUTE'), 'check function open');
  select count(*) into n from pg_publication_tables where tablename = 'wishes';
  perform private.test_check(n = 0, 'wishes are live');

  -- ---------- Anna and Alma build the same list: a or b or c, then d alone, then e or f ----------
  set local role authenticated;
  for k in 1..2 loop
    owner := case k when 1 then pA else pL end;
    perform private.test_as(case k when 1 then uA else uL end);
    insert into public.wishes (owner_id, title, or_group) values (owner, 'a', case k when 1 then g else h end), (owner, 'b', case k when 1 then g else h end);
    insert into public.wishes (owner_id, title) values (owner, 'c'), (owner, 'd'), (owner, 'e'), (owner, 'f');
    update public.wishes set or_group = case k when 1 then g else h end where owner_id = owner and title = 'c';
    update public.wishes set or_group = gen_random_uuid() where owner_id = owner and title = 'e';
    update public.wishes set or_group = private.test_group_of(private.test_id(owner, 'e')) where owner_id = owner and title = 'f';
  end loop;
  perform private.test_as(uA);
  perform private.test_check(private.test_groups(pA) = 'a:1 b:1 c:1 d:- e:2 f:2', 'Anna groups: ' || private.test_groups(pA));

  -- ---------- others cannot group, regroup or borrow a group ----------
  perform private.test_as(uB);
  perform private.test_check(private.test_groups(pA) = 'a:1 b:1 c:1 d:- e:2 f:2', 'Ben sees the groups: ' || private.test_groups(pA));
  update public.wishes set or_group = null where owner_id = pA;
  update public.wishes set or_group = gB where owner_id = pA and title = 'd';
  perform private.test_check(private.test_group_of(private.test_id(pA, 'a')) = g and private.test_group_of(private.test_id(pA, 'd')) is null,
    'Ben changed groups at Anna''s');
  insert into public.wishes (owner_id, title) values (pB, 'mine');
  ok := false;
  begin update public.wishes set or_group = g where owner_id = pB; exception when raise_exception then ok := true; end;
  perform private.test_check(ok, 'Ben put his wish into Anna''s group');
  ok := false;
  begin insert into public.wishes (owner_id, title, or_group) values (pB, 'sneaky', g); exception when raise_exception then ok := true; end;
  perform private.test_check(ok, 'Ben added a wish to Anna''s group');
  update public.wishes set or_group = gB where owner_id = pB;
  perform private.test_check(private.test_group_of(private.test_id(pB, 'mine')) = gB, 'Ben cannot group his own wish');
  ok := false;
  begin insert into public.wishes (owner_id, title, or_group) values (pA, 'for Anna', gB); exception when insufficient_privilege or raise_exception then ok := true; end;
  perform private.test_check(ok, 'Ben added a wish to Anna''s list');
  perform private.test_as(uD);
  update public.wishes set or_group = null;
  perform private.test_as(uA);
  ok := false;
  begin update public.wishes set or_group = gB where owner_id = pA and title = 'd'; exception when raise_exception then ok := true; end;
  perform private.test_check(ok, 'Anna borrowed Ben''s group');

  -- ---------- two givers reserve two options of one group ----------
  perform private.test_as(uB);
  insert into public.reservations (wish_id, reserved_by) values (private.test_id(pA, 'a'), pB);
  perform private.test_as(uC);
  insert into public.reservations (wish_id, reserved_by) values (private.test_id(pA, 'b'), pC), (private.test_id(pA, 'e'), pC);
  select count(*) into n from public.reservations r where r.wish_id in (private.test_id(pA, 'a'), private.test_id(pA, 'b'));
  perform private.test_check(n = 2, 'two options of one group cannot both be reserved');
  ok := false;
  begin insert into public.reservations (wish_id, reserved_by) values (private.test_id(pA, 'a'), pC); exception when unique_violation then ok := true; end;
  perform private.test_check(ok, 'one option reserved twice');

  -- ---------- deleting: reserved options vanish for the owner, the group stays for the givers ----------
  for k in 1..2 loop
    owner := case k when 1 then pA else pL end;
    perform private.test_as(case k when 1 then uA else uL end);
    perform public.delete_wish(private.test_id(owner, 'a'));
    perform public.delete_wish(private.test_id(owner, 'c'));
    perform public.delete_wish(private.test_id(owner, 'e'));
    s1 := private.test_groups(owner);
    if k = 1 then s2 := s1; end if;
  end loop;
  perform private.test_check(s1 = s2, 'Anna sees other than Alma: ' || s2 || ' / ' || s1);
  perform private.test_check(s1 = 'b:1 d:- f:2', 'what is left: ' || s1);
  perform private.test_as(uA);
  update public.wishes set or_group = null where owner_id = pA and title = 'a';
  perform private.test_as(uB);
  perform private.test_check(private.test_groups(pA) = 'a:1 b:1 d:- e:2 f:2', 'Ben lost the group: ' || private.test_groups(pA));
  -- the owner groups the rest anew; a hidden option of the old group does not stand in the way
  perform private.test_as(uA);
  update public.wishes set or_group = g where owner_id = pA and title in ('d', 'f');
  perform private.test_check(private.test_groups(pA) = 'b:1 d:1 f:1', 'regroup: ' || private.test_groups(pA));
  -- a group whose only option is hidden (e) still belongs to Anna's list
  perform private.test_as(uB);
  ok := false;
  begin update public.wishes set or_group = private.test_group_of(private.test_id(pA, 'e')) where owner_id = pB;
  exception when raise_exception then ok := true; end;
  perform private.test_check(ok, 'Ben took over a group with only a hidden option');
  -- released: the hidden option is gone for good, group or not
  perform private.test_as(uB);
  delete from public.reservations where reserved_by = pB;
  reset role;
  select count(*) into n from public.wishes where owner_id = pA and title = 'a';
  perform private.test_check(n = 0, 'released hidden option left over');

  -- ---------- gifted: leaves the owner's list, the group stays for the giver ----------
  set local role authenticated;
  perform private.test_as(uC);
  perform public.set_gifted(private.test_id(pA, 'b'), true);
  perform private.test_check(private.test_group_of(private.test_id(pA, 'b')) = g, 'gifted option lost its group');
  perform private.test_as(uA);
  perform private.test_check(private.test_groups(pA) = 'd:1 f:1', 'Anna after the gift: ' || private.test_groups(pA));
  reset role;

  select count(*), count(*) filter (where not r.ok), coalesce(string_agg(r.what, ' | ') filter (where not r.ok), '')
  into n, k, s1 from private.test_result r;
  raise exception 'RESULT %/% passed %', n - k, n, s1;
end;
$$;
