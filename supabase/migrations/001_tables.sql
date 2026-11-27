-- Core tables for the family wishlist.
-- Everyone is signed in as an anonymous Supabase user; `devices` maps that auth user to a person.

create table public.circles (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 60),
  created_at timestamptz not null default now()
);

create table public.persons (
  id uuid primary key default gen_random_uuid(),
  display_name text not null check (char_length(display_name) between 1 and 40),
  is_admin boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.circle_members (
  circle_id uuid not null references public.circles(id) on delete cascade,
  person_id uuid not null references public.persons(id) on delete cascade,
  primary key (circle_id, person_id)
);
create index circle_members_person_idx on public.circle_members (person_id);

-- Invite codes are stored only as sha256 hashes; the plain code exists only in the invite link.
create table public.invites (
  id uuid primary key default gen_random_uuid(),
  person_id uuid not null references public.persons(id) on delete cascade,
  code_hash text not null unique,
  created_at timestamptz not null default now(),
  revoked_at timestamptz
);
create index invites_person_idx on public.invites (person_id);

create table public.devices (
  user_id uuid primary key references auth.users(id) on delete cascade,
  person_id uuid not null references public.persons(id) on delete cascade,
  invite_id uuid references public.invites(id) on delete cascade,
  created_at timestamptz not null default now()
);
create index devices_person_idx on public.devices (person_id);

create table public.wishes (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.persons(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 120),
  url text check (url is null or (url ~* '^https?://' and char_length(url) <= 2000)),
  price text check (price is null or char_length(price) <= 30),
  note text check (note is null or char_length(note) <= 1000),
  image_path text check (image_path is null or char_length(image_path) <= 200),
  favorite boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- set when the owner deletes a wish that someone already reserved (owner never learns which case it was)
  deleted_at timestamptz,
  -- set by the reserver after the gift was handed over; the wish then leaves the owner's list
  gifted_at timestamptz
);
create index wishes_owner_idx on public.wishes (owner_id);

-- Separate random id as primary key: realtime DELETE events carry only the primary key,
-- so a wish id here would leak "this wish was reserved" to the list owner.
create table public.reservations (
  id uuid primary key default gen_random_uuid(),
  wish_id uuid not null unique references public.wishes(id) on delete cascade,
  reserved_by uuid not null references public.persons(id) on delete cascade,
  created_at timestamptz not null default now()
);
create index reservations_by_idx on public.reservations (reserved_by);

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  list_owner_id uuid not null references public.persons(id) on delete cascade,
  author_id uuid not null references public.persons(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 2000),
  created_at timestamptz not null default now()
);
create index messages_list_idx on public.messages (list_owner_id, created_at);
create index messages_author_idx on public.messages (author_id);

create function public.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger wishes_touch before update on public.wishes
for each row execute function public.touch_updated_at();
