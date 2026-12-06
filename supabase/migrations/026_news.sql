-- 026: news. One-way notes from an admin to everyone (like patch notes): a banner in the app until it is tapped away,
-- and a history under "?". Nobody answers. Read by everyone who has a device, across all circles (Vitus' choice):
-- a note says nothing about any list, wish or person.
-- Written, changed and deleted only by an admin, through the functions below. Translation like the chat (018, b78d1e7):
-- the note is saved at once, the writer's device translates it afterwards and stores that through news_set_tr.
-- Which notes a device has tapped away stays on the device; the database does not know it.
-- A push (edge function notify, { news: <id> }) is optional, once per note, and never carries the text.

create table public.news (
  id uuid primary key default gen_random_uuid(),
  author_id uuid references public.persons(id) on delete set null,
  body text not null check (char_length(body) between 1 and 2000),
  tr jsonb check (private.tr_ok(tr)),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  pushed_at timestamptz
);
create index news_created on public.news (created_at desc);

alter table public.news enable row level security;
revoke all on public.news from anon, authenticated;
grant select on public.news to authenticated;
create policy news_select on public.news for select to authenticated
using ((select private.me()) is not null);

-- Everybody gets a pulse, so open apps show a new note (or drop a deleted one) right away.
-- Rows another transaction is pulsing right now are skipped: their person gets that pulse anyway.
create function private.pulse_everyone() returns void
language sql set search_path = '' as $$
  update public.pulses p set changed_at = clock_timestamp()
  from (select p2.id from public.pulses p2 order by p2.id for update skip locked) due
  where due.id = p.id
$$;

-- news null: a new note by me. Otherwise: change that note (any admin). A changed text loses its translation.
create function public.admin_news_save(body text, news uuid default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  cleaned text := btrim(coalesce(body, ''));
  saved uuid;
begin
  perform private.require_admin();
  if cleaned = '' then raise exception 'empty news'; end if;
  if char_length(cleaned) > 2000 then raise exception 'news too long'; end if;
  if news is null then
    insert into public.news (author_id, body) values (private.me(), cleaned) returning id into saved;
  else
    update public.news n
    set body = cleaned,
        tr = case when n.body = cleaned then n.tr end,
        updated_at = case when n.body = cleaned then n.updated_at else now() end
    where n.id = admin_news_save.news
    returning n.id into saved;
    if saved is null then raise exception 'unknown news'; end if;
  end if;
  perform private.pulse_everyone();
  return saved;
end;
$$;

create function public.admin_news_delete(news uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_admin();
  delete from public.news n where n.id = admin_news_delete.news;
  if not found then raise exception 'unknown news'; end if;
  perform private.pulse_everyone();
end;
$$;

-- The translation, once, after saving (again after a change of the text). Only an admin; a note that is not there
-- or already has one stays as it is.
create function public.news_set_tr(news uuid, tr jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_admin();
  update public.news n set tr = news_set_tr.tr where n.id = news_set_tr.news and n.tr is null;
  if found then perform private.pulse_everyone(); end if;
end;
$$;

revoke all on function private.pulse_everyone() from public, anon, authenticated;
revoke all on function public.admin_news_save(text, uuid), public.admin_news_delete(uuid), public.news_set_tr(uuid, jsonb)
  from public, anon, authenticated;
grant execute on function public.admin_news_save(text, uuid), public.admin_news_delete(uuid), public.news_set_tr(uuid, jsonb)
  to authenticated;
