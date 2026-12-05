-- 015: "this or that" wishes. Every option stays a normal wish; wishes of one list with the same or_group form
-- one group of options. Reserving, secrecy and the access rules stay as they are (one reservation per wish), so
-- several givers can each reserve a different option of the same group.
-- Only the owner of the list sets or_group: the same column rights and row rules as title or note (002, 010).
-- Deleting stays as it is (delete_wish): a reserved option is only hidden from the owner and keeps its group for
-- its giver; if one option is left, it is simply a group of one, which the app shows as a normal wish.

alter table public.wishes add column or_group uuid;
create index wishes_or_group_idx on public.wishes (or_group) where or_group is not null;

grant insert (or_group), update (or_group) on public.wishes to authenticated;

-- A group belongs to one list. Givers see the group ids of the lists they give to, so without this check they
-- could put a wish of their own into someone else's group. Hidden (deleted, gifted) wishes count as well.
create function private.check_or_group() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.wishes w where w.or_group = new.or_group and w.owner_id <> new.owner_id) then
    raise exception 'or_group belongs to another list';
  end if;
  return new;
end;
$$;
revoke all on function private.check_or_group() from public, anon, authenticated;

create trigger wishes_or_group before insert or update of or_group on public.wishes
for each row when (new.or_group is not null) execute function private.check_or_group();
