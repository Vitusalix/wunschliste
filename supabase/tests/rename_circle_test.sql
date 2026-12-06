-- Tests for 022_rename_circle.sql: who may rename a circle, what a name may be, who gets a pulse.
-- Run the whole file as one statement. It always ends with an error "RESULT x/y passed ..." on purpose,
-- so every test row, table and function in here is rolled back.
-- Cast: Anna is admin in circle F, Gina is admin in circle G only, Ben is in F without admin rights, Hugo only in G.
do $$
declare
  uA uuid := gen_random_uuid(); uB uuid := gen_random_uuid(); uG uuid := gen_random_uuid(); uH uuid := gen_random_uuid();
  pA uuid; pB uuid; pG uuid; pH uuid; cF uuid; cG uuid;
  n int; k int; s1 text; before timestamptz;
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

  -- ---------- setup (as owner) ----------
  insert into auth.users (id, aud, role, is_anonymous, created_at, updated_at)
  select u, 'authenticated', 'authenticated', true, now(), now() from unnest(array[uA, uB, uG, uH]) u;
  insert into public.circles (name) values ('F') returning id into cF;
  insert into public.circles (name) values ('G') returning id into cG;
  insert into public.persons (display_name, is_admin) values ('Anna', true) returning id into pA;
  insert into public.persons (display_name, is_admin) values ('Gina', true) returning id into pG;
  insert into public.persons (display_name) values ('Ben') returning id into pB;
  insert into public.persons (display_name) values ('Hugo') returning id into pH;
  insert into public.circle_members values (cF, pA), (cF, pB), (cG, pG), (cG, pH);
  insert into public.devices (user_id, person_id) values (uA, pA), (uB, pB), (uG, pG), (uH, pH);
  update public.pulses set changed_at = now() - interval '1 hour' where person_id in (pA, pB, pG, pH);
  before := now() - interval '1 minute';

  -- ---------- rights ----------
  perform private.test_check(not has_function_privilege('anon', 'public.admin_rename_circle(uuid, text)', 'EXECUTE'), 'anon may call it');
  perform private.test_check(has_function_privilege('authenticated', 'public.admin_rename_circle(uuid, text)', 'EXECUTE'), 'devices cannot call it');

  -- ---------- who may ----------
  set local role authenticated;
  perform private.test_as(uB);
  perform private.test_check(private.test_try(format('public.admin_rename_circle(%L, %L)', cF, 'X')) = '!admin only', 'Ben renames his circle');
  perform private.test_as(uG);
  perform private.test_check(private.test_try(format('public.admin_rename_circle(%L, %L)', cF, 'X')) = '!unknown circle', 'Gina renames a circle she is not in');
  perform private.test_check(private.test_try(format('public.admin_rename_circle(%L, %L)', gen_random_uuid(), 'X')) = '!unknown circle', 'a circle that does not exist');
  reset role;
  select string_agg(c.name, ',' order by c.name) into s1 from public.circles c where c.id in (cF, cG);
  perform private.test_check(s1 = 'F,G', 'names unchanged after refusals: ' || s1);
  select count(*) into n from public.pulses p where p.person_id in (pA, pB, pG, pH) and p.changed_at > before;
  perform private.test_check(n = 0, 'pulses after refusals: ' || n);

  -- ---------- what a name may be ----------
  set local role authenticated;
  perform private.test_as(uA);
  perform private.test_check(private.test_try(format('public.admin_rename_circle(%L, %L)', cF, '   ')) = '!bad name', 'empty name');
  perform private.test_check(private.test_try(format('public.admin_rename_circle(%L, null)', cF)) = '!bad name', 'no name');
  perform private.test_check(private.test_try(format('public.admin_rename_circle(%L, %L)', cF, repeat('x', 61))) = '!bad name', 'too long');
  perform public.admin_rename_circle(cF, '  Weihnachten  ');
  reset role;
  select c.name into s1 from public.circles c where c.id = cF;
  perform private.test_check(s1 = 'Weihnachten', 'renamed and trimmed: ' || coalesce(s1, '-'));
  select c.name into s1 from public.circles c where c.id = cG;
  perform private.test_check(s1 = 'G', 'the other circle stays: ' || coalesce(s1, '-'));
  select count(*) filter (where p.person_id in (pA, pB)), count(*) filter (where p.person_id in (pG, pH)) into n, k
  from public.pulses p where p.person_id in (pA, pB, pG, pH) and p.changed_at > before;
  perform private.test_check(n = 2 and k = 0, 'pulses for the members only: ' || n || '/' || k);
  set local role authenticated;
  perform private.test_as(uA);
  perform public.admin_rename_circle(cF, repeat('y', 60));
  reset role;
  select char_length(c.name) into n from public.circles c where c.id = cF;
  perform private.test_check(n = 60, '60 letters are fine: ' || n);
  set local role authenticated;
  perform private.test_as(uB);
  select c.name into s1 from public.circles c where c.id = cF;
  perform private.test_check(s1 = repeat('y', 60), 'Ben sees the new name');
  reset role;

  select count(*), count(*) filter (where not r.ok), coalesce(string_agg(r.what, ' | ') filter (where not r.ok), '')
  into n, k, s1 from private.test_result r;
  raise exception 'RESULT %/% passed %', n - k, n, s1;
end;
$$;
