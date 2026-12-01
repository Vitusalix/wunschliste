-- A fixed place for every wish. An import adds many wishes in the same moment, so sorting by time alone left
-- their order to chance: different on every device, and different again after each change.
-- Numbers must not give anything away. "Highest number + 1" would: delete the last wish and add a new one, and its
-- number tells whether the deleted one was still there, hidden because it was reserved. So each person has a counter
-- of their own that never goes back and does not look at the wishes at all.

-- For nobody to read: the last number given to a person's wishes.
create table private.places (
  person_id uuid primary key references public.persons(id) on delete cascade,
  last bigint not null
);
alter table private.places enable row level security;
revoke all on private.places from public, anon, authenticated;

alter table public.wishes add column position bigint;

-- Existing wishes as js/listview.js shows them without a place: by age, those of one moment by name. Hidden ones
-- are counted on their own: a gap between the visible numbers, or in front of the next new one, would show the owner
-- that a wish they deleted had been reserved. Nobody changed anything here, so the date of the last change stays.
alter table public.wishes disable trigger wishes_touch;
update public.wishes w set position = n.place
from (
  select id, row_number() over (
    partition by owner_id, (deleted_at is null and gifted_at is null)
    order by created_at, lower(title), id) as place
  from public.wishes
) n
where n.id = w.id;
alter table public.wishes enable trigger wishes_touch;

insert into private.places (person_id, last)
select owner_id, count(*) from public.wishes where deleted_at is null and gifted_at is null group by owner_id;

alter table public.wishes alter column position set not null;

create function private.place_wish() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into private.places as p (person_id, last) values (new.owner_id, 1)
  on conflict (person_id) do update set last = p.last + 1
  returning p.last into new.position;
  return new;
end;
$$;
revoke all on function private.place_wish() from public, anon, authenticated;

-- Row by row in the order of the list, so an import keeps its order. Nobody may choose a number: there is no
-- insert or update right on this column (see 002 and 010).
create trigger wishes_place before insert on public.wishes
for each row execute function private.place_wish();

-- The owner's wishes in this order. Ids that are not among their visible wishes (someone else's, hidden, invented)
-- are passed over without a word; visible wishes that are missing follow in the order they had.
-- One statement, so one pulse. Hidden wishes keep their number and the counter only serves as a lock: two devices
-- sorting at the same time wait for each other instead of blocking each other.
create function public.reorder_wishes(ids uuid[]) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.me();
begin
  if me is null then
    raise exception 'unknown person';
  end if;
  perform 1 from private.places where person_id = me for update;
  update public.wishes w set position = n.place
  from (
    select o.id, row_number() over (order by i.nr nulls last, o.position, o.created_at, o.id) as place
    from public.wishes o
    left join (
      select x.id, min(x.nr) as nr from unnest(ids) with ordinality x(id, nr) group by x.id
    ) i on i.id = o.id
    where o.owner_id = me and o.deleted_at is null and o.gifted_at is null
  ) n
  where n.id = w.id and w.position <> n.place;
end;
$$;
revoke all on function public.reorder_wishes(uuid[]) from public, anon;
grant execute on function public.reorder_wishes(uuid[]) to authenticated;
