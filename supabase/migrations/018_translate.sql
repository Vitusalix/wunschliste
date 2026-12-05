-- 018: translations between German and English. Each person chooses the language they read (persons.lang); what
-- others write is shown in it. The translation is made once, on the writer's device, right before saving (edge function
-- translate, js/translate.js), and it is stored in the same row as the text, in the column tr. So exactly the rules of
-- the text apply to it: who may not see a wish, a chat message or a gift idea does not see its translation either,
-- not in a list, not in a count, not in a pulse, not in an error. Nothing in here reads or writes anything for
-- someone else, and the server never translates on its own.
--   tr = { "title": { "lang": "de", "en": "Glass teapot" }, "note": { "lang": "none" } }   null: not translated yet
-- When a text changes and its tr does not come along, the stale translation of that field is dropped (keep_tr_fresh).

-- ---------- the language a person reads ----------
-- Readable like the name (persons_select). Only the person changes it, through set_my_lang.
alter table public.persons add column lang text not null default 'de' check (lang in ('de', 'en'));

create function public.set_my_lang(lang text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if lang is null or lang not in ('de', 'en') then raise exception 'unknown language'; end if;
  update public.persons p set lang = set_my_lang.lang where p.id = private.me();
end;
$$;

-- ---------- the shape of tr ----------
create function private.tr_ok(tr jsonb) returns boolean
language sql immutable set search_path = '' as $$
  select tr is null or (
    jsonb_typeof(tr) = 'object'
    and pg_column_size(tr) <= 16000
    and not exists (select 1 from jsonb_each(tr) e where jsonb_typeof(e.value) <> 'object')
  )
$$;

-- A changed text loses the translation of that field, unless a new tr comes in the same update.
create function private.keep_tr_fresh() returns trigger
language plpgsql set search_path = '' as $$
declare
  field text;
begin
  if new.tr is not null and new.tr is not distinct from old.tr then
    foreach field in array tg_argv loop
      if (to_jsonb(new) ->> field) is distinct from (to_jsonb(old) ->> field) then
        new.tr := new.tr - field;
      end if;
    end loop;
  end if;
  return new;
end;
$$;

-- ---------- wishes: the owner writes tr with the wish, like the title ----------
alter table public.wishes add column tr jsonb check (private.tr_ok(tr));
grant insert (tr), update (tr) on public.wishes to authenticated;
create trigger wishes_tr_fresh before update on public.wishes
for each row execute function private.keep_tr_fresh('title', 'note');

-- ---------- chat: the author writes tr with the message; messages are never edited ----------
alter table public.messages add column tr jsonb check (private.tr_ok(tr));

-- A message saved without a translation gets it later, once, from its author, as long as they may still see the chat.
-- No pulse (messages have no update trigger): the others see it with their next reload.
create function public.message_set_tr(message uuid, tr jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.messages m set tr = message_set_tr.tr
  where m.id = message and m.tr is null and m.author_id = private.me() and private.is_giver_of(m.list_owner_id);
end;
$$;

-- ---------- gift ideas: no direct access (016), so two functions with the rules of gift_list and gift_update ----------
alter table public.gifts add column tr jsonb check (private.tr_ok(tr));
create trigger gifts_tr_fresh before update on public.gifts
for each row execute function private.keep_tr_fresh('title', 'note');

-- The translations of the ideas I may see (exactly the filter of gift_list).
create function public.gift_tr_list()
returns table (id uuid, tr jsonb)
language sql stable security definer set search_path = '' as $$
  select g.id, g.tr
  from public.gifts g
  where g.circle_id in (select private.my_circles()) and private.sees_gift(g.recipient_id, g.circle_id) and g.tr is not null
$$;

-- Only who added the idea, like gift_update, and with the same answer for an idea that is not there for them.
create function public.gift_set_tr(gift uuid, tr jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.gifts x set tr = gift_set_tr.tr
  where x.id = gift and x.created_by = private.me() and private.sees_gift(x.recipient_id, x.circle_id);
  if not found then perform private.gift_unknown(); end if;
end;
$$;

-- ---------- rights ----------
-- tr_ok runs in the check constraints, as whoever writes the row; it only looks at the value it is given.
revoke all on function private.tr_ok(jsonb), private.keep_tr_fresh() from public, anon, authenticated;
grant execute on function private.tr_ok(jsonb) to authenticated;
revoke all on function public.set_my_lang(text), public.message_set_tr(uuid, jsonb), public.gift_tr_list(),
  public.gift_set_tr(uuid, jsonb) from public, anon;
grant execute on function public.set_my_lang(text), public.message_set_tr(uuid, jsonb), public.gift_tr_list(),
  public.gift_set_tr(uuid, jsonb) to authenticated;
