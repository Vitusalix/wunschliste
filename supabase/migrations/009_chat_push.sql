-- Chat: replies and a reference to a wish. Push notices: one subscription per device.
-- Still holds: the list owner never receives anything of their own chat (messages_select is unchanged),
-- and push notices only ever go to givers of that list (Edge Function notify).

alter table public.messages
  add column reply_to uuid references public.messages(id) on delete set null,
  add column wish_id uuid references public.wishes(id) on delete set null;
create index messages_reply_idx on public.messages (reply_to);
create index messages_wish_idx on public.messages (wish_id);

-- A reply must point into the same chat, a wish reference to a wish of that list.
-- Security definer, because a policy on messages must not read messages itself (recursion).
create function private.message_refs_ok(owner uuid, reply uuid, wish uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select (reply is null or exists (
            select 1 from public.messages r where r.id = reply and r.list_owner_id = owner))
     and (wish is null or exists (
            select 1 from public.wishes w where w.id = wish and w.owner_id = owner))
$$;
revoke all on function private.message_refs_ok(uuid, uuid, uuid) from public, anon;
grant execute on function private.message_refs_ok(uuid, uuid, uuid) to authenticated;

drop policy messages_insert on public.messages;
create policy messages_insert on public.messages for insert to authenticated
with check (
  author_id = (select private.me())
  and private.is_giver_of(list_owner_id)
  and private.message_refs_ok(list_owner_id, reply_to, wish_id)
);

-- ---------- push ----------
-- Browser push subscriptions. Tied to the device, so they vanish when a device is signed out by a new link.
create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  person_id uuid not null references public.persons(id) on delete cascade,
  user_id uuid not null references public.devices(user_id) on delete cascade,
  endpoint text not null unique check (char_length(endpoint) <= 1000),
  p256dh text not null check (char_length(p256dh) between 20 and 200),
  auth text not null check (char_length(auth) between 8 and 100),
  created_at timestamptz not null default now()
);
create index push_subscriptions_person_idx on public.push_subscriptions (person_id);
create index push_subscriptions_user_idx on public.push_subscriptions (user_id);

-- The VAPID key pair, created by the Edge Function on first use. Never readable by app users.
create table public.push_config (
  id int primary key check (id = 1),
  public_key text not null,
  private_jwk jsonb not null,
  created_at timestamptz not null default now()
);

-- Each message triggers notices at most once.
create table public.push_sent (
  message_id uuid primary key references public.messages(id) on delete cascade,
  sent_at timestamptz not null default now()
);

-- Only the Edge Function (service role) touches these tables.
alter table public.push_subscriptions enable row level security;
alter table public.push_config enable row level security;
alter table public.push_sent enable row level security;
revoke all on public.push_subscriptions, public.push_config, public.push_sent from anon, authenticated;

-- Devices register through these two functions only. Allowed: the push services of Chrome/Android,
-- Apple, Firefox and Edge (the Edge Function sends requests only to those).
create function public.save_push(sub_endpoint text, sub_p256dh text, sub_auth text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.me();
begin
  if me is null then
    raise exception 'unknown person';
  end if;
  if sub_endpoint !~ '^https://([a-z0-9-]+\.)*(fcm\.googleapis\.com|push\.apple\.com|push\.services\.mozilla\.com|notify\.windows\.com)/' then
    raise exception 'unsupported push service';
  end if;
  insert into public.push_subscriptions (person_id, user_id, endpoint, p256dh, auth)
  values (me, auth.uid(), sub_endpoint, sub_p256dh, sub_auth)
  on conflict (endpoint) do update
    set person_id = excluded.person_id, user_id = excluded.user_id,
        p256dh = excluded.p256dh, auth = excluded.auth;
end;
$$;

create function public.delete_push(sub_endpoint text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.push_subscriptions where endpoint = sub_endpoint and user_id = auth.uid();
end;
$$;

revoke all on function public.save_push(text, text, text), public.delete_push(text) from public, anon;
grant execute on function public.save_push(text, text, text), public.delete_push(text) to authenticated;
