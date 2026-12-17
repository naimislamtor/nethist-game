-- Who is Spy saved rooms. Run this once in Supabase: SQL Editor -> New query -> paste -> Run.
-- Needs coins.sql first (profiles, spend_coins). Only the game server (secret key) can use these.

create table if not exists public.spy_rooms (
  code text primary key,
  owner uuid not null references public.profiles(id) on delete cascade,
  name text not null,
  visibility text not null default 'public' check (visibility in ('public', 'private')),
  password_hash text,
  mode text not null default 'classic' check (mode in ('classic', 'blank')),
  size integer not null default 6 check (size between 4 and 8),
  admins uuid[] not null default '{}',
  created_at timestamptz not null default now(),
  used_at timestamptz not null default now()
);
create index if not exists spy_rooms_owner on public.spy_rooms (owner);
alter table public.spy_rooms enable row level security;
-- no policies: players never read this table directly, the server does

-- Pays the room fee and saves the room, all or nothing. Returns the coins left.
create or replace function public.spy_room_create(p_owner uuid, p_code text, p_name text, p_visibility text,
  p_password_hash text, p_mode text, p_size integer, p_fee integer, p_max integer)
returns bigint language plpgsql security definer set search_path = public as $$
declare v bigint;
begin
  if (select count(*) from spy_rooms where owner = p_owner) >= p_max then raise exception 'too_many_rooms'; end if;
  update profiles set coins = coins - p_fee where id = p_owner and coins >= p_fee returning coins into v;
  if v is null then raise exception 'not_enough_coins:%', p_owner; end if;
  insert into coin_transactions (user_id, amount, reason) values (p_owner, -p_fee, 'spy_room');
  insert into spy_rooms (code, owner, name, visibility, password_hash, mode, size)
    values (p_code, p_owner, p_name, p_visibility, nullif(p_password_hash, ''), p_mode, p_size);
  return v;
end $$;

create or replace function public.spy_room_get(p_code text)
returns setof public.spy_rooms language sql security definer set search_path = public as $$
  select * from spy_rooms where code = p_code;
$$;

-- Rooms I own or help run, newest use first.
create or replace function public.spy_room_mine(p_user uuid)
returns setof public.spy_rooms language sql security definer set search_path = public as $$
  select * from spy_rooms where owner = p_user or p_user = any(admins) order by used_at desc limit 20;
$$;

create or replace function public.spy_room_save(p_code text, p_owner uuid, p_name text, p_visibility text,
  p_password_hash text, p_mode text, p_size integer, p_admins uuid[])
returns void language sql security definer set search_path = public as $$
  update spy_rooms set owner = p_owner, name = p_name, visibility = p_visibility, password_hash = nullif(p_password_hash, ''),
    mode = p_mode, size = p_size, admins = p_admins, used_at = now()
  where code = p_code;
$$;

create or replace function public.spy_room_delete(p_code text, p_owner uuid)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  delete from spy_rooms where code = p_code and owner = p_owner;
  return found;
end $$;

revoke all on function public.spy_room_create(uuid, text, text, text, text, text, integer, integer, integer) from public, anon, authenticated;
revoke all on function public.spy_room_get(text) from public, anon, authenticated;
revoke all on function public.spy_room_mine(uuid) from public, anon, authenticated;
revoke all on function public.spy_room_save(text, uuid, text, text, text, text, integer, uuid[]) from public, anon, authenticated;
revoke all on function public.spy_room_delete(text, uuid) from public, anon, authenticated;
grant execute on function public.spy_room_create(uuid, text, text, text, text, text, integer, integer, integer) to service_role;
grant execute on function public.spy_room_get(text) to service_role;
grant execute on function public.spy_room_mine(uuid) to service_role;
grant execute on function public.spy_room_save(text, uuid, text, text, text, text, integer, uuid[]) to service_role;
grant execute on function public.spy_room_delete(text, uuid) to service_role;
