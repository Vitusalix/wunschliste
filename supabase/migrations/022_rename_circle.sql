-- 022: rename a circle ("Familie" -> "Weihnachten"). Only an admin who is a member of that circle, like admin_create_person.
-- Everybody in the circle gets a pulse, so their apps load the new name right away (a name says nothing secret).

create function public.admin_rename_circle(circle uuid, name text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  cleaned text := btrim(coalesce(name, ''));
begin
  perform private.require_admin();
  if not exists (
    select 1 from public.circle_members m where m.circle_id = circle and m.person_id = private.me()
  ) then
    raise exception 'unknown circle';
  end if;
  if char_length(cleaned) not between 1 and 60 then raise exception 'bad name'; end if;
  update public.circles c set name = cleaned where c.id = circle;
  -- Rows another transaction is pulsing right now are skipped: their person gets that pulse anyway.
  update public.pulses p set changed_at = clock_timestamp()
  from (
    select p2.id from public.pulses p2
    join public.circle_members m on m.person_id = p2.person_id and m.circle_id = circle
    order by p2.id
    for update of p2 skip locked
  ) due
  where due.id = p.id;
end;
$$;

revoke all on function public.admin_rename_circle(uuid, text) from public, anon, authenticated;
grant execute on function public.admin_rename_circle(uuid, text) to authenticated;
