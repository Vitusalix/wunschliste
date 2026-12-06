-- Tests for 012_position.sql: the order of wishes, and what its numbers could tell the gifted person.
-- Run the whole file as one statement. It always ends with an error "RESULT x/y passed ..." on purpose,
-- so every test row, table and function in here is rolled back.
-- Cast: Anna and Alma do exactly the same; somebody reserves at Anna's, nobody at Alma's. Whatever the numbers of
-- their wishes are, they have to be the same. Ben and Cara reserve; Dora is in another circle; X is a stranger.
do $$
declare
  uA uuid := gen_random_uuid(); uL uuid := gen_random_uuid(); uB uuid := gen_random_uuid();
  uD uuid := gen_random_uuid(); uX uuid := gen_random_uuid();
  pA uuid; pL uuid; pB uuid; pC uuid; pD uuid; cF uuid; cG uuid;
  n int; k int; ok boolean; s1 text; s2 text; s3 text; ids uuid[]; hidden uuid; gone uuid; stamp timestamptz;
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
  -- what the caller gets to see of a list, e.g. "a1 b2 c4"
  create function private.test_list(owner uuid) returns text
  language sql set search_path = '' as $f$
    select coalesce(string_agg(w.title || w.position, ' ' order by w.position, w.created_at, w.id), '')
    from public.wishes w where w.owner_id = owner
  $f$;
  create function private.test_id(owner uuid, name text) returns uuid
  language sql security definer set search_path = '' as $f$
    select w.id from public.wishes w where w.owner_id = owner and w.title = name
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
  select u, 'authenticated', 'authenticated', true, now(), now() from unnest(array[uA, uL, uB, uD, uX]) u;
  insert into public.circles (name) values ('F') returning id into cF;
  insert into public.circles (name) values ('G') returning id into cG;
  insert into public.persons (display_name, is_admin) values ('Anna', true) returning id into pA;
  insert into public.persons (display_name) values ('Alma') returning id into pL;
  insert into public.persons (display_name) values ('Ben') returning id into pB;
  insert into public.persons (display_name) values ('Cara') returning id into pC;
  insert into public.persons (display_name) values ('Dora') returning id into pD;
  insert into public.circle_members values (cF, pA), (cF, pL), (cF, pB), (cF, pC), (cG, pD);
  insert into public.devices (user_id, person_id) values (uA, pA), (uL, pL), (uB, pB), (uD, pD);

  -- ---------- rights ----------
  select count(*) into n from unnest(array['anon', 'authenticated']) r, unnest(array['INSERT', 'UPDATE']) what
  where has_column_privilege(r, 'public.wishes', 'position', what);
  perform private.test_check(n = 0, 'a number can be chosen');
  select count(*) into n from unnest(array['anon', 'authenticated']) r,
    unnest(array['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER']) what
  where has_table_privilege(r, 'private.places', what);
  perform private.test_check(n = 0, 'rights on the counters');
  perform private.test_check((select relrowsecurity from pg_class where oid = 'private.places'::regclass), 'counters without row level security');
  perform private.test_check(not has_function_privilege('anon', 'public.reorder_wishes(uuid[], uuid)', 'EXECUTE')
    and not has_function_privilege('authenticated', 'private.place_wish()', 'EXECUTE'), 'function open to the wrong people');
  perform private.test_check((select attnotnull from pg_attribute where attrelid = 'public.wishes'::regclass and attname = 'position'),
    'wishes without a place are possible');
  select count(*) into n from pg_publication_tables where tablename in ('places', 'wishes');
  perform private.test_check(n = 0, 'counters or wishes are live');

  -- ---------- an import keeps its order, and what others do in between does not show ----------
  set local role authenticated;
  perform private.test_as(uA);
  insert into public.wishes (owner_id, title)
  select pA, x.title from json_to_recordset('[{"title":"a"},{"title":"b"},{"title":"c"}]') as x(title text);
  perform private.test_as(uB);
  insert into public.wishes (owner_id, title) values (pB, 'x'), (pB, 'y');
  perform private.test_check(private.test_list(pB) = 'x1 y2', 'Ben does not start at 1');
  perform private.test_as(uL);
  insert into public.wishes (owner_id, title)
  select pL, x.title from json_to_recordset('[{"title":"a"},{"title":"b"},{"title":"c"}]') as x(title text);
  insert into public.wishes (owner_id, title) values (pL, 'd');
  perform private.test_as(uA);
  insert into public.wishes (owner_id, title) values (pA, 'd');
  perform private.test_check(private.test_list(pA) = 'a1 b2 c3 d4', 'order of an import: ' || private.test_list(pA));
  perform private.test_as(uL);
  perform private.test_check(private.test_list(pL) = 'a1 b2 c3 d4', 'others change the numbers: ' || private.test_list(pL));

  -- ---------- nobody chooses a number ----------
  perform private.test_as(uA);
  ok := false;
  begin insert into public.wishes (owner_id, title, position) values (pA, 'z', 1); exception when insufficient_privilege then ok := true; end;
  perform private.test_check(ok, 'number chosen while adding');
  ok := false;
  begin update public.wishes set position = 99 where owner_id = pA; exception when insufficient_privilege then ok := true; end;
  perform private.test_check(ok, 'number chosen while editing');
  ok := false;
  begin select count(*) into n from private.places; exception when insufficient_privilege then ok := true; end;
  perform private.test_check(ok, 'counters readable');
  -- an attempt for someone else is refused and does not move their counter
  ok := false;
  begin insert into public.wishes (owner_id, title) values (pL, 'for Alma'); exception when insufficient_privilege then ok := true; end;
  perform private.test_check(ok, 'wish for someone else possible');

  -- ---------- the trap: delete the last wish and one in the middle, then add a new one ----------
  perform private.test_as(uB);
  insert into public.reservations (wish_id, reserved_by) values (private.test_id(pA, 'd'), pB), (private.test_id(pA, 'b'), pB);
  for k in 1..2 loop
    perform private.test_as(case k when 1 then uA else uL end);
    gone := case k when 1 then pA else pL end;
    perform public.delete_wish(private.test_id(gone, 'd'));
    perform public.delete_wish(private.test_id(gone, 'b'));
    insert into public.wishes (owner_id, title) values (gone, 'e');
    s1 := private.test_list(gone);
    if k = 1 then s2 := s1; end if;
  end loop;
  perform private.test_check(s1 = s2 and s1 = 'a1 c3 e5', 'ANNA CAN TELL A RESERVED WISH BY THE NEXT NUMBER: ' || s2 || ' / ' || s1);

  -- ---------- sorting: the same for both, whatever is hidden ----------
  for k in 1..2 loop
    perform private.test_as(case k when 1 then uA else uL end);
    gone := case k when 1 then pA else pL end;
    perform public.reorder_wishes(array[private.test_id(gone, 'e'), private.test_id(gone, 'a')]);
    insert into public.wishes (owner_id, title) values (gone, 'f');
    s1 := private.test_list(gone);
    if k = 1 then s2 := s1; end if;
  end loop;
  perform private.test_check(s1 = s2 and s1 = 'e1 a2 c3 f6', 'ANNA CAN TELL BY SORTING: ' || s2 || ' / ' || s1);
  -- sorted twice, also as one whole list
  perform private.test_as(uA);
  perform public.reorder_wishes(array[private.test_id(pA, 'f'), private.test_id(pA, 'c'), private.test_id(pA, 'a'), private.test_id(pA, 'e')]);
  perform private.test_check(private.test_list(pA) = 'f1 c2 a3 e4', 'sorting the whole list: ' || private.test_list(pA));
  reset role;
  perform private.test_check((select string_agg(w.title || w.position, ' ' order by w.title) from public.wishes w
    where w.owner_id = pA and w.deleted_at is not null) = 'b2 d4', 'hidden wishes lost their number');
  set local role authenticated;

  -- ---------- what does not belong there is passed over without a word ----------
  hidden := private.test_id(pA, 'b');
  s1 := 'ok'; s2 := 'ok'; s3 := 'ok';
  begin perform public.reorder_wishes(array[private.test_id(pA, 'a'), hidden]); exception when others then s1 := sqlstate || sqlerrm; end;
  perform private.test_check(private.test_list(pA) = 'a1 f2 c3 e4', 'sorting with a hidden wish: ' || private.test_list(pA));
  begin perform public.reorder_wishes(array[private.test_id(pA, 'a'), gen_random_uuid()]); exception when others then s2 := sqlstate || sqlerrm; end;
  begin perform public.reorder_wishes(array[private.test_id(pA, 'a'), private.test_id(pB, 'x')]); exception when others then s3 := sqlstate || sqlerrm; end;
  perform private.test_check(s1 = 'ok' and s2 = 'ok' and s3 = 'ok', 'ANNA CAN TELL A HIDDEN WISH BY THE ANSWER: ' || s1 || ' / ' || s2 || ' / ' || s3);
  perform private.test_check(private.test_list(pA) = 'a1 f2 c3 e4', 'sorting with foreign ids: ' || private.test_list(pA));
  begin
    perform public.reorder_wishes(array[private.test_id(pA, 'c'), private.test_id(pA, 'a'), null, private.test_id(pA, 'c'),
      private.test_id(pA, 'a'), private.test_id(pA, 'f'), private.test_id(pA, 'c')]);
    perform private.test_check(private.test_list(pA) = 'c1 a2 f3 e4', 'the first mention counts: ' || private.test_list(pA));
    perform public.reorder_wishes('{}');
    perform public.reorder_wishes(null);
  exception when others then s1 := sqlstate || sqlerrm; end;
  perform private.test_check(s1 = 'ok' and private.test_list(pA) = 'c1 a2 f3 e4', 'doubles, nothing and null: ' || s1 || ' ' || private.test_list(pA));
  perform private.test_as(uB);
  perform public.reorder_wishes(array[private.test_id(pA, 'e'), private.test_id(pA, 'f')]);
  perform private.test_as(uA);
  perform private.test_check(private.test_list(pA) = 'c1 a2 f3 e4', 'Ben can sort the list of Anna');
  perform private.test_check(private.test_list(pB) = 'x1 y2', 'sorting moved the wishes of Ben');
  perform private.test_as(uX);
  ok := false;
  begin perform public.reorder_wishes('{}'); exception when others then ok := sqlerrm = 'unknown person'; end;
  perform private.test_check(ok, 'a stranger can sort');

  -- ---------- pulses: one for a change, none without; not for another circle ----------
  perform private.test_as(uA);
  perform private.test_pulses(array[pA]);
  perform public.reorder_wishes(array[private.test_id(pA, 'e'), private.test_id(pA, 'f'), private.test_id(pA, 'a'), private.test_id(pA, 'c')]);
  perform private.test_check(private.test_pulses(array[pA, pB, pC, pD]) = '1/1/1/0', 'pulses for sorting');
  perform public.reorder_wishes(array[private.test_id(pA, 'e'), private.test_id(pA, 'f'), private.test_id(pA, 'a'), private.test_id(pA, 'c')]);
  perform private.test_check(private.test_pulses(array[pA, pB, pC, pD]) = '0/0/0/0', 'pulses without a new order');
  insert into public.wishes (owner_id, title) select pA, 'w' || lpad(i::text, 2, '0') from generate_series(1, 50) i;
  perform private.test_check(private.test_pulses(array[pA, pB, pC, pD]) = '1/1/1/0', 'pulses for an import of fifty');
  select count(*) into n from (select title, position, lag(position) over (order by title) as before
    from public.wishes where owner_id = pA and title like 'w__') x where x.before is not null and x.position <> x.before + 1;
  perform private.test_check(n = 0, 'an import of fifty is out of order');

  -- ---------- handed over: not counted while sorting; taken back: the place stays ----------
  perform private.test_as(uB);
  insert into public.reservations (wish_id, reserved_by) values (private.test_id(pA, 'f'), pB);
  perform public.set_gifted(private.test_id(pA, 'f'), true);
  perform private.test_as(uA);
  perform public.reorder_wishes(array[private.test_id(pA, 'c'), private.test_id(pA, 'f'), private.test_id(pA, 'e')]);
  select string_agg(title || position, ' ' order by position) into s1 from public.wishes where owner_id = pA and position <= 3;
  perform private.test_check(s1 = 'c1 e2 a3', 'a handed over wish takes a number while sorting: ' || s1);
  perform private.test_as(uB);
  perform public.set_gifted(private.test_id(pA, 'f'), false);
  perform private.test_as(uA);
  select position into n from public.wishes where owner_id = pA and title = 'f';
  perform private.test_check(n = 2, 'place lost after "handed over" was taken back');

  -- ---------- a whole round as before: editing does not move anything, people go with their counter ----------
  update public.wishes set note = 'new' where id = private.test_id(pA, 'f');
  select position into n from public.wishes where owner_id = pA and title = 'f';
  perform private.test_check(n = 2, 'editing moves a wish');
  perform public.admin_remove_person(pB);
  reset role;
  select count(*) into n from private.places where person_id = pB;
  perform private.test_check(n = 0, 'counter of a removed person left over');
  select count(*) into n from private.places where person_id in (pA, pL);
  perform private.test_check(n = 2, 'counters of the others gone');

  select count(*), count(*) filter (where not r.ok), coalesce(string_agg(r.what, ' | ') filter (where not r.ok), '')
  into n, k, s1 from private.test_result r;
  raise exception 'RESULT %/% passed %', n - k, n, s1;
end;
$$;
