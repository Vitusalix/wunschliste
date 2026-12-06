-- Way back from 023_chat_circle.sql: one chat per list again, for everyone sharing a circle with the owner.
-- The messages stay; which circle they were written in is lost.
drop trigger messages_circle on public.messages;
drop function private.message_circle();

drop policy messages_insert on public.messages;
drop policy messages_select on public.messages;
drop function private.message_refs_ok(uuid, uuid, uuid, uuid);

create function private.message_refs_ok(owner uuid, reply uuid, wish uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select (reply is null or exists (
            select 1 from public.messages r where r.id = reply and r.list_owner_id = owner))
     and (wish is null or exists (
            select 1 from public.wishes w where w.id = wish and w.owner_id = owner))
$$;
revoke all on function private.message_refs_ok(uuid, uuid, uuid) from public, anon;
grant execute on function private.message_refs_ok(uuid, uuid, uuid) to authenticated;

create policy messages_select on public.messages for select to authenticated
using (private.is_giver_of(list_owner_id));

create policy messages_insert on public.messages for insert to authenticated
with check (
  author_id = (select private.me())
  and private.is_giver_of(list_owner_id)
  and private.message_refs_ok(list_owner_id, reply_to, wish_id)
);

create or replace function public.message_set_tr(message uuid, tr jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.messages m set tr = message_set_tr.tr
  where m.id = message and m.tr is null and m.author_id = private.me() and private.is_giver_of(m.list_owner_id);
end;
$$;

create or replace function private.pulse_messages() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  owners uuid[];
begin
  if tg_op = 'DELETE' then
    select array_agg(r.list_owner_id) into owners from old_rows r;
  else
    select array_agg(r.list_owner_id) into owners from new_rows r;
  end if;
  if owners is not null then
    perform private.pulse(owners, null);
  end if;
  return null;
end;
$$;
drop function private.pulse_chats(uuid[], uuid[]);

drop index public.messages_circle_idx;
alter table public.messages drop column circle_id;
