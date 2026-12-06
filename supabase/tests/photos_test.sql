-- Tests for 019_photos.sql, as one statement that always ends with an exception (so nothing stays):
-- "RESULT n/m passed <failed checks>". Made-up people only.
-- Anna and Ben share circle F; Cara and Dora share circle H. Nobody else shares anything.
do $$
declare
  uA uuid := gen_random_uuid(); uB uuid := gen_random_uuid(); uC uuid := gen_random_uuid();
  uD uuid := gen_random_uuid(); uX uuid := gen_random_uuid();
  pA uuid; pB uuid; pC uuid; pD uuid; cF uuid; cH uuid;
  fA text; fB text;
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
  create function private.test_err(call text) returns text
  language plpgsql set search_path = '' as $f$
  begin
    execute call;
    return 'ok';
  exception when others then
    return sqlstate || ' ' || sqlerrm;
  end;
  $f$;
  -- what the person sees, counted in the bucket
  create function private.test_files() returns int
  language sql set search_path = '' as $f$ select count(*)::int from storage.objects where bucket_id = 'person-photos' $f$;
  -- the photo as the owner of the database sees it
  create function private.test_photo(person uuid) returns text
  language sql security definer set search_path = '' as $f$ select coalesce(photo_path, '-') from public.persons where id = person $f$;

  insert into auth.users (id, aud, role, is_anonymous, created_at, updated_at)
  select u, 'authenticated', 'authenticated', true, now(), now() from unnest(array[uA, uB, uC, uD, uX]) u;
  insert into public.circles (name) values ('F') returning id into cF;
  insert into public.circles (name) values ('H') returning id into cH;
  insert into public.persons (display_name, is_admin) values ('Anna', true) returning id into pA;
  insert into public.persons (display_name) values ('Ben') returning id into pB;
  insert into public.persons (display_name) values ('Cara') returning id into pC;
  insert into public.persons (display_name) values ('Dora') returning id into pD;
  insert into public.circle_members values (cF, pA), (cF, pB), (cH, pC), (cH, pD);
  insert into public.devices (user_id, person_id) values (uA, pA), (uB, pB), (uC, pC), (uD, pD);
  fA := pA || '/' || gen_random_uuid() || '.jpg';
  fB := pB || '/' || gen_random_uuid() || '.jpg';

  -- the setup
  select count(*) into n from storage.buckets
  where id = 'person-photos' and not public and file_size_limit = 524288 and allowed_mime_types = array['image/jpeg'];
  perform private.test_check(n = 1, 'no private bucket person-photos for jpeg up to 512 KB');
  perform private.test_check(not has_function_privilege('anon', 'public.set_my_photo(text, uuid)', 'EXECUTE'), 'anon may call set_my_photo');
  perform private.test_check(has_function_privilege('authenticated', 'public.set_my_photo(text, uuid)', 'EXECUTE'), 'app users cannot call set_my_photo');
  perform private.test_check(private.test_err(format('update public.persons set photo_path = %L where id = %L', 'x', pA)) like '23514%',
    'a photo path that is no file name');
  perform set_config('storage.allow_delete_query', 'true', true);

  set local role authenticated;
  -- uploading: only into one's own folder
  perform private.test_as(uA);
  perform private.test_check(private.test_err(format('insert into storage.objects (bucket_id, name) values (%L, %L)', 'person-photos', fA)) = 'ok',
    'Anna cannot upload her photo');
  perform private.test_check(private.test_err(format('insert into storage.objects (bucket_id, name) values (%L, %L)', 'person-photos', fB)) <> 'ok',
    'Anna uploaded into Ben''s folder');
  perform private.test_check(private.test_err(format('insert into storage.objects (bucket_id, name) values (%L, %L)', 'person-photos', 'x/' || fA)) <> 'ok',
    'Anna uploaded outside any folder of hers');
  perform private.test_as(uB);
  perform private.test_check(private.test_err(format('insert into storage.objects (bucket_id, name) values (%L, %L)', 'person-photos', fB)) = 'ok',
    'Ben cannot upload his photo');
  perform private.test_check(private.test_err(format('insert into storage.objects (bucket_id, name) values (%L, %L)', 'wish-images', pA || '/w.jpg')) <> 'ok',
    'Ben put a wish picture into Anna''s folder');

  -- setting: only an own file that is there
  perform private.test_as(uA);
  perform private.test_pulses(array[pA]);
  for k in 1..5 loop
    e1 := private.test_err(format('select public.set_my_photo(%L)', case k
      when 1 then fB                                          -- Ben's file
      when 2 then pA || '/' || gen_random_uuid() || '.jpg'    -- not uploaded
      when 3 then pA || '/../' || fB                          -- a way out of the folder
      when 4 then pA || '/x.png'                              -- no name of the app
      else upper(fA) end));                                   -- the same in capitals
    perform private.test_check(e1 like 'P0002%', format('set_my_photo case %s: %s', k, e1));
  end loop;
  perform private.test_check(private.test_photo(pA) = '-', 'a refused call set a photo');
  perform private.test_check(private.test_pulses(array[pA, pB]) = '0/0', 'refused calls pulsed');
  perform public.set_my_photo(fA);
  perform private.test_check(private.test_photo(pA) = fA, 'Anna''s photo not set: ' || private.test_photo(pA));
  s1 := private.test_pulses(array[pA, pB, pC, pD]);
  perform private.test_check(s1 = '1/1/0/0', 'pulses for Anna''s photo (Anna/Ben/Cara/Dora): ' || s1);

  -- reading: oneself and whoever shares a circle, nobody else
  select count(*) into n from public.persons where photo_path is not null;
  perform private.test_check(n = 1, 'Anna counts photos: ' || n);
  perform private.test_check(private.test_files() = 2, 'Anna sees in the bucket: ' || private.test_files());
  perform private.test_as(uB);
  perform private.test_check(private.test_files() = 2, 'Ben sees in the bucket: ' || private.test_files());
  select photo_path into s1 from public.persons where id = pA;
  perform private.test_check(s1 = fA, 'Ben does not see Anna''s photo path');
  perform private.test_as(uC);
  perform private.test_check(private.test_files() = 0, 'Cara sees in the bucket: ' || private.test_files());
  perform private.test_as(uX);
  perform private.test_check(private.test_files() = 0, 'a device without person sees in the bucket: ' || private.test_files());
  perform private.test_check(private.test_err('select public.set_my_photo(null)') like '42501%', 'a device without person set a photo');

  -- changing: never somebody else's
  perform private.test_as(uB);
  e1 := private.test_err(format('update public.persons set photo_path = %L where id = %L', fB, pA));
  s1 := private.test_err(format('update public.persons set photo_path = %L where id = %L', fB, pB));
  perform private.test_check(e1 like '42501%' and s1 like '42501%', 'Ben may write photo paths directly: ' || e1 || ' / ' || s1);
  perform private.test_check(private.test_photo(pA) = fA and private.test_photo(pB) = '-', 'Ben wrote photo paths directly');
  delete from storage.objects where bucket_id = 'person-photos' and name = fA;
  perform private.test_as(uA);
  perform private.test_check(private.test_files() = 2, 'Ben deleted Anna''s file');

  -- removing: path gone, file deletable by Anna only
  perform public.set_my_photo(null);
  perform private.test_check(private.test_photo(pA) = '-', 'Anna''s photo still set');
  s1 := private.test_pulses(array[pA, pB, pC, pD]);
  perform private.test_check(s1 = '1/1/0/0', 'pulses for removing (Anna/Ben/Cara/Dora): ' || s1);
  delete from storage.objects where bucket_id = 'person-photos' and name = fA;
  perform private.test_check(private.test_files() = 1, 'Anna could not delete her file');

  -- a person leaving the circle: the photo is no longer readable
  perform private.test_as(uB);
  perform public.set_my_photo(fB);
  reset role;
  delete from public.circle_members where circle_id = cF and person_id = pB;
  set local role authenticated;
  perform private.test_as(uA);
  perform private.test_check(private.test_files() = 0, 'Anna still reads Ben''s photo after he left: ' || private.test_files());

  reset role;
  select count(*), count(*) filter (where not r.ok), coalesce(string_agg(r.what, ' | ') filter (where not r.ok), '')
  into n, k, s1 from private.test_result r;
  raise exception 'RESULT %/% passed %', n - k, n, s1;
end;
$$;
