-- Tests for 016_gifts.sql: gift ideas, who may see and change them, and what the gifted person could find out.
-- Run the whole file as one statement. It always ends with an error "RESULT x/y passed ..." on purpose,
-- so every test row, table and function in here is rolled back.
-- Cast: ideas are for Anna. Alma is in the same circle and nobody has ideas for her: whatever Anna gets to see or
-- hear has to be the same as for Alma. Ben and Cara give in circle F; circle H is Anna, Ben and Dora only.
do $$
declare
  uA uuid := gen_random_uuid(); uL uuid := gen_random_uuid(); uB uuid := gen_random_uuid();
  uC uuid := gen_random_uuid(); uD uuid := gen_random_uuid();
  pA uuid; pL uuid; pB uuid; pC uuid; pD uuid; cF uuid; cH uuid;
  i1 uuid; i2 uuid; i3 uuid; iH uuid; nobody uuid := gen_random_uuid();
  n int; k int; ok boolean; s1 text; s2 text; e1 text; e2 text;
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
  -- what the caller sees of the ideas: titles with buyer, e.g. "a:Ben b:-"
  create function private.test_ideas() returns text
  language sql set search_path = '' as $f$
    select coalesce(string_agg(g.title || ':' || coalesce((select p.display_name from public.persons p where p.id = g.buyer_id), '-')
      || case when g.gifted_at is null then '' else '!' end, ' ' order by g.title), '') from public.gift_list() g
  $f$;
  -- the error a call ends with, as "code message", or "ok"
  create function private.test_err(call text) returns text
  language plpgsql set search_path = '' as $f$
  begin
    execute call;
    return 'ok';
  exception when others then
    return sqlstate || ' ' || sqlerrm;
  end;
  $f$;
  create function private.test_files() returns int
  language sql set search_path = '' as $f$ select count(*)::int from storage.objects where bucket_id = 'gift-images' $f$;
  create function private.test_owner_view() returns text
  language sql security definer set search_path = '' as $f$
    select coalesce(string_agg(g.title || ':' || coalesce(g.buyer_id::text, '-'), ' ' order by g.title), '') from public.gifts g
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

  -- ---------- rights ----------
  select count(*) into n from unnest(array['anon', 'authenticated']) r,
    unnest(array['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER']) what
  where has_table_privilege(r, 'public.gifts', what);
  perform private.test_check(n = 0, 'app users have rights on the gifts table');
  perform private.test_check((select relrowsecurity from pg_class where oid = 'public.gifts'::regclass), 'gifts without row level security');
  select count(*) into n from pg_publication_tables where tablename = 'gifts';
  perform private.test_check(n = 0, 'gifts are live');
  select count(*) into n from unnest(array['public.gift_list()', 'public.gift_add(uuid, uuid, text, text, text, text, text[])',
    'public.gift_update(uuid, text, text, text, text, text[])', 'public.gift_delete(uuid)', 'public.gift_buy(uuid, boolean)',
    'public.gift_gifted(uuid, boolean)', 'private.sees_gift(uuid, uuid)', 'private.sees_gift_file(text)',
    'private.gift_paths_ok(text[], uuid, uuid, uuid)', 'private.gift_unknown()', 'private.pulse_circles(uuid[], uuid[])',
    'private.pulse_gifts()']) f
  where has_function_privilege('anon', f, 'EXECUTE');
  perform private.test_check(n = 0, 'anon may call gift functions');
  select count(*) into n from unnest(array['private.gift_paths_ok(text[], uuid, uuid, uuid)', 'private.gift_unknown()',
    'private.pulse_circles(uuid[], uuid[])', 'private.pulse_gifts()']) f
  where has_function_privilege('authenticated', f, 'EXECUTE');
  perform private.test_check(n = 0, 'app users may call internal gift functions');
  perform private.test_check(has_function_privilege('authenticated', 'public.gift_list()', 'EXECUTE')
    and has_function_privilege('authenticated', 'public.gift_buy(uuid, boolean)', 'EXECUTE'), 'app users cannot call gift_list or gift_buy');
  select count(*) into n from storage.buckets where id = 'gift-images' and not public;
  perform private.test_check(n = 1, 'no private bucket gift-images');
  -- Supabase refuses to delete files by SQL unless this is set, as the Storage API does for its own statements.
  perform set_config('storage.allow_delete_query', 'true', true);

  -- ---------- Ben and Cara note ideas for Anna ----------
  set local role authenticated;
  perform private.test_pulses(array[pA]);
  perform private.test_as(uB);
  i1 := public.gift_add(cF, pA, 'a', 'https://example.org/a', '20 €', 'blue', array[cF || '/' || pA || '/' || pB || '/x1.jpg']);
  i2 := public.gift_add(cF, pA, 'b');
  iH := public.gift_add(cH, pA, 'h');
  perform private.test_as(uC);
  i3 := public.gift_add(cF, pA, 'c');
  s1 := private.test_pulses(array[pA, pL, pB, pC, pD]);
  perform private.test_check(s1 = '0/3/4/3/1', 'pulses for adding (Anna/Alma/Ben/Cara/Dora): ' || s1);
  perform private.test_check(private.test_ideas() = 'a:- b:- c:-', 'Cara sees: ' || private.test_ideas());
  perform private.test_as(uB);
  perform private.test_check(private.test_ideas() = 'a:- b:- c:- h:-', 'Ben sees: ' || private.test_ideas());
  perform private.test_as(uD);
  perform private.test_check(private.test_ideas() = 'h:-', 'Dora sees: ' || private.test_ideas());

  -- ---------- Anna sees exactly what Alma sees of her own ideas: nothing ----------
  perform private.test_as(uA);
  s1 := private.test_ideas();
  perform private.test_as(uL);
  s2 := private.test_ideas();
  perform private.test_check(s1 = '' and s2 = 'a:- b:- c:-', 'Anna sees her ideas: ' || s1 || ' / Alma: ' || s2);
  perform private.test_as(uA);
  select count(*) into n from public.gift_list() g where g.recipient_id = pA;
  perform private.test_check(n = 0, 'Anna counts her ideas');
  -- every call on her idea answers like an id that was never there
  for k in 1..5 loop
    e1 := private.test_err(format(case k
      when 1 then 'select public.gift_update(%L, ''x'')' when 2 then 'select public.gift_delete(%L)'
      when 3 then 'select public.gift_buy(%L, true)' when 4 then 'select public.gift_buy(%L, false)'
      else 'select public.gift_gifted(%L, true)' end, i1));
    e2 := private.test_err(format(case k
      when 1 then 'select public.gift_update(%L, ''x'')' when 2 then 'select public.gift_delete(%L)'
      when 3 then 'select public.gift_buy(%L, true)' when 4 then 'select public.gift_buy(%L, false)'
      else 'select public.gift_gifted(%L, true)' end, nobody));
    perform private.test_check(e1 = e2 and e1 like 'P0002%', format('call %s: Anna on her idea "%s", on nothing "%s"', k, e1, e2));
  end loop;
  e1 := private.test_err(format('select public.gift_add(%L, %L, %L)', cF, pA, repeat('x', 500)));
  e2 := private.test_err(format('select public.gift_add(%L, %L, %L)', cF, nobody, 'x'));
  perform private.test_check(e1 = e2 and e1 like 'P0002%', 'Anna adds for herself: ' || e1 || ' / for nobody: ' || e2);
  perform private.test_check(private.test_files() = 0, 'Anna sees files: ' || private.test_files());
  perform private.test_check(private.test_owner_view() = 'a:- b:- c:- h:-', 'Anna''s calls changed ideas: ' || private.test_owner_view());

  -- ---------- other circles ----------
  perform private.test_as(uD);
  e1 := private.test_err(format('select public.gift_buy(%L, true)', i1));
  perform private.test_check(e1 like 'P0002%', 'Dora buys an idea of circle F: ' || e1);
  e1 := private.test_err(format('select public.gift_add(%L, %L, %L)', cF, pA, 'd'));
  perform private.test_check(e1 like 'P0002%', 'Dora adds in circle F: ' || e1);
  e1 := private.test_err(format('select public.gift_add(%L, %L, %L)', cH, pC, 'd'));
  perform private.test_check(e1 like 'P0002%', 'Dora adds for Cara, who is not in H: ' || e1);
  perform private.test_as(uC);
  e1 := private.test_err(format('select public.gift_buy(%L, true)', iH));
  perform private.test_check(e1 like 'P0002%', 'Cara buys an idea of circle H: ' || e1);

  -- ---------- only who added an idea changes or deletes it ----------
  perform private.test_as(uC);
  perform private.test_check(private.test_err(format('select public.gift_update(%L, ''changed'')', i1)) like 'P0002%', 'Cara changed Ben''s idea');
  perform private.test_check(private.test_err(format('select public.gift_delete(%L)', i1)) like 'P0002%', 'Cara deleted Ben''s idea');
  perform private.test_as(uB);
  perform public.gift_update(i2, 'b2', null, '5 €', 'note', '{}');
  perform private.test_check(private.test_ideas() = 'a:- b2:- c:- h:-', 'Ben could not change his idea: ' || private.test_ideas());
  perform private.test_check(private.test_err(format('select public.gift_update(%L, ''b'', null, null, null, array[%L])', i2,
    cF || '/' || pA || '/' || pC || '/x.jpg')) <> 'ok', 'Ben points his idea at Cara''s picture');
  perform private.test_check(private.test_err(format('select public.gift_add(%L, %L, ''p'', null, null, null, array[%L])', cF, pA,
    cF || '/' || pL || '/' || pB || '/x.jpg')) <> 'ok', 'Ben adds a picture from Alma''s folder');
  perform private.test_check(private.test_err(format('select public.gift_add(%L, %L, ''p'', null, null, null, array[%L])', cF, pA,
    cF || '/' || pA || '/' || pB || '/../x.jpg')) <> 'ok', 'Ben adds a picture path with ..');

  -- ---------- "Ich besorge das" ----------
  perform private.test_pulses(array[pA]);
  perform private.test_as(uC);
  perform public.gift_buy(i1, true);
  perform private.test_as(uB);
  perform private.test_check(private.test_err(format('select public.gift_buy(%L, true)', i1)) like 'P0001%', 'Ben took Cara''s idea over');
  perform private.test_check(private.test_err(format('select public.gift_buy(%L, false)', i1)) like 'P0001%', 'Ben gave back for Cara');
  perform private.test_check(private.test_err(format('select public.gift_gifted(%L, true)', i1)) like 'P0002%', 'Ben marked Cara''s as given');
  perform private.test_as(uC);
  perform public.gift_gifted(i1, true);
  perform private.test_check(private.test_ideas() = 'a:Cara! b2:- c:-', 'after buying and giving: ' || private.test_ideas());
  perform public.gift_buy(i1, false);
  perform private.test_check(private.test_ideas() = 'a:- b2:- c:-', 'after giving back: ' || private.test_ideas());
  perform public.gift_buy(i1, true);
  s1 := private.test_pulses(array[pA, pL, pB, pC, pD]);
  perform private.test_check(s1 = '0/4/4/4/0', 'pulses for buying (Anna/Alma/Ben/Cara/Dora): ' || s1);

  -- ---------- pictures ----------
  perform private.test_as(uB);
  insert into storage.objects (bucket_id, name) values ('gift-images', cF || '/' || pA || '/' || pB || '/x1.jpg');
  insert into storage.objects (bucket_id, name) values ('gift-images', cH || '/' || pA || '/' || pB || '/h1.jpg');
  perform private.test_check(private.test_files() = 2, 'Ben sees his files: ' || private.test_files());
  perform private.test_as(uC);
  perform private.test_check(private.test_files() = 1, 'Cara sees files: ' || private.test_files());
  delete from storage.objects where bucket_id = 'gift-images';
  ok := false;
  begin insert into storage.objects (bucket_id, name) values ('gift-images', cF || '/' || pA || '/' || pB || '/c.jpg');
  exception when insufficient_privilege then ok := true; end;
  perform private.test_check(ok, 'Cara writes into Ben''s folder');
  perform private.test_as(uD);
  perform private.test_check(private.test_files() = 1, 'Dora sees files: ' || private.test_files());
  perform private.test_as(uA);
  perform private.test_check(private.test_files() = 0, 'Anna sees files: ' || private.test_files());
  ok := false;
  begin insert into storage.objects (bucket_id, name) values ('gift-images', cF || '/' || pA || '/' || pA || '/a.jpg');
  exception when insufficient_privilege then ok := true; end;
  perform private.test_check(ok, 'Anna writes a picture for herself');
  delete from storage.objects where bucket_id = 'gift-images';
  perform private.test_as(uL);
  ok := false;
  begin insert into storage.objects (bucket_id, name) values ('gift-images', cF || '/' || pA || '/' || pL || '/a.jpg');
  exception when insufficient_privilege then ok := true; end;
  perform private.test_check(not ok, 'Alma cannot write a picture for Anna');
  delete from storage.objects where bucket_id = 'gift-images' and name like '%/' || pL || '/%';
  perform private.test_check(private.test_files() = 1, 'Alma sees files: ' || private.test_files());
  perform private.test_as(uB);
  perform private.test_check(private.test_files() = 2, 'Ben''s files were deleted by others: ' || private.test_files());
  delete from storage.objects where bucket_id = 'gift-images' and name like cH || '/%';
  perform private.test_check(private.test_files() = 1, 'Ben cannot delete his own file');
  perform private.test_check(not private.sees_gift_file('x/y/z/w.jpg') and not private.sees_gift_file(cF || '/' || pA || '/w.jpg')
    and not private.sees_gift_file(''), 'odd paths count as visible');

  -- ---------- deleting ----------
  perform private.test_pulses(array[pA]);
  perform private.test_as(uB);
  perform public.gift_delete(i2);
  s1 := private.test_pulses(array[pA, pL, pB, pC, pD]);
  perform private.test_check(s1 = '0/1/1/1/0', 'pulses for deleting (Anna/Alma/Ben/Cara/Dora): ' || s1);
  perform private.test_check(private.test_ideas() = 'a:Cara c:- h:-', 'after deleting: ' || private.test_ideas());

  -- ---------- leaving and removing ----------
  reset role;
  delete from public.circle_members where circle_id = cF and person_id = pA;
  set local role authenticated;
  perform private.test_as(uC);
  perform private.test_check(private.test_ideas() = '', 'Anna left, Cara still sees: ' || private.test_ideas());
  perform private.test_check(private.test_files() = 0, 'Anna left, Cara still sees files');
  reset role;
  insert into public.circle_members values (cF, pA);
  set local role authenticated;
  perform private.test_check(private.test_ideas() = 'a:Cara c:-', 'Anna is back: ' || private.test_ideas());
  perform private.test_as(uA);
  perform private.test_pulses(array[pA]);
  perform public.admin_remove_person(pC);
  s1 := private.test_pulses(array[pA, pL, pB]);
  perform private.test_check(s1 = '0/2/2', 'pulses for removing Cara (Anna/Alma/Ben): ' || s1);
  perform private.test_check(private.test_owner_view() = 'a:- h:-', 'after removing Cara: ' || private.test_owner_view());
  reset role;

  select count(*), count(*) filter (where not r.ok), coalesce(string_agg(r.what, ' | ') filter (where not r.ok), '')
  into n, k, s1 from private.test_result r;
  raise exception 'RESULT %/% passed %', n - k, n, s1;
end;
$$;
