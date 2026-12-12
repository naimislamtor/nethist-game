-- Friends and chat for Nethist Game.
-- Run once in Supabase: SQL Editor -> New query -> paste all -> Run. Safe to run again.
-- Needs coins.sql to have been run first (uses public.profiles).
-- As with coins: only the game server (secret key) can call these functions.

-- a short public number to find each other, e.g. 100023
create sequence if not exists public.player_no_seq start 100001;
alter table public.profiles add column if not exists player_no bigint unique default nextval('public.player_no_seq');
update public.profiles set player_no = nextval('public.player_no_seq') where player_no is null;

create table if not exists public.friendships (
  requester uuid not null references public.profiles (id) on delete cascade,
  addressee uuid not null references public.profiles (id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted')),
  created_at timestamptz not null default now(),
  primary key (requester, addressee),
  check (requester <> addressee)
);
create index if not exists friendships_addressee_idx on public.friendships (addressee);

create table if not exists public.messages (
  id bigserial primary key,
  from_user uuid not null references public.profiles (id) on delete cascade,
  to_user uuid not null references public.profiles (id) on delete cascade,
  body text not null check (char_length(body) between 1 and 500),
  created_at timestamptz not null default now()
);
create index if not exists messages_pair_idx on public.messages ((least(from_user, to_user)), (greatest(from_user, to_user)), id desc);

alter table public.friendships enable row level security;
alter table public.messages enable row level security;
drop policy if exists "read own friendships" on public.friendships;
create policy "read own friendships" on public.friendships for select to authenticated using (auth.uid() in (requester, addressee));
drop policy if exists "read own messages" on public.messages;
create policy "read own messages" on public.messages for select to authenticated using (auth.uid() in (from_user, to_user));
grant select on public.friendships, public.messages to authenticated;

-- keep the shown name up to date (called when a player connects)
create or replace function public.set_display_name(p_user uuid, p_name text)
returns bigint language sql security definer set search_path = public as $$
  update profiles set display_name = p_name where id = p_user returning player_no;
$$;

create or replace function public.search_players(p_user uuid, p_query text)
returns table (id uuid, name text, player_no bigint)
language sql security definer set search_path = public as $$
  select p.id, p.display_name, p.player_no from profiles p
  where p.id <> p_user and (p.player_no::text = trim(p_query) or p.display_name ilike '%' || trim(p_query) || '%')
  order by (p.player_no::text = trim(p_query)) desc, p.display_name
  limit 10;
$$;

-- returns 'sent', 'accepted' (they had already asked us) or 'exists'
create or replace function public.friend_request(p_from uuid, p_to uuid)
returns text language plpgsql security definer set search_path = public as $$
begin
  if p_from = p_to then raise exception 'self'; end if;
  if exists (select 1 from friendships where requester = p_to and addressee = p_from) then
    update friendships set status = 'accepted' where requester = p_to and addressee = p_from;
    return 'accepted';
  end if;
  insert into friendships (requester, addressee) values (p_from, p_to) on conflict do nothing;
  return case when found then 'sent' else 'exists' end;
end $$;

-- accept or decline a request (decline also removes a friend)
create or replace function public.friend_respond(p_user uuid, p_other uuid, p_accept boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_accept then
    update friendships set status = 'accepted' where requester = p_other and addressee = p_user;
  else
    delete from friendships where (requester = p_other and addressee = p_user) or (requester = p_user and addressee = p_other);
  end if;
end $$;

create or replace function public.friends_list(p_user uuid)
returns table (id uuid, name text, player_no bigint, status text, last_body text, last_from uuid, last_at timestamptz)
language sql security definer set search_path = public as $$
  select o.id, o.display_name, o.player_no,
    case when f.status = 'accepted' then 'friend' when f.requester = p_user then 'outgoing' else 'incoming' end,
    m.body, m.from_user, m.created_at
  from friendships f
  join profiles o on o.id = case when f.requester = p_user then f.addressee else f.requester end
  left join lateral (
    select body, from_user, created_at from messages
    where least(from_user, to_user) = least(p_user, o.id) and greatest(from_user, to_user) = greatest(p_user, o.id)
    order by id desc limit 1
  ) m on true
  where p_user in (f.requester, f.addressee)
  order by m.created_at desc nulls last, o.display_name;
$$;

create or replace function public.send_message(p_from uuid, p_to uuid, p_body text)
returns table (id bigint, created_at timestamptz)
language plpgsql security definer set search_path = public as $$
declare v_id bigint; v_at timestamptz;
begin
  if not exists (select 1 from friendships f where f.status = 'accepted'
                 and ((f.requester = p_from and f.addressee = p_to) or (f.requester = p_to and f.addressee = p_from))) then
    raise exception 'not_friends';
  end if;
  insert into messages (from_user, to_user, body) values (p_from, p_to, p_body)
  returning messages.id, messages.created_at into v_id, v_at;
  id := v_id; created_at := v_at;
  return next;
end $$;

create or replace function public.messages_with(p_user uuid, p_other uuid, p_limit integer)
returns table (id bigint, from_user uuid, body text, created_at timestamptz)
language sql security definer set search_path = public as $$
  select * from (
    select m.id, m.from_user, m.body, m.created_at from messages m
    where least(m.from_user, m.to_user) = least(p_user, p_other) and greatest(m.from_user, m.to_user) = greatest(p_user, p_other)
    order by m.id desc limit least(p_limit, 100)
  ) t order by id;
$$;

revoke all on function public.set_display_name(uuid, text) from public, anon, authenticated;
revoke all on function public.search_players(uuid, text) from public, anon, authenticated;
revoke all on function public.friend_request(uuid, uuid) from public, anon, authenticated;
revoke all on function public.friend_respond(uuid, uuid, boolean) from public, anon, authenticated;
revoke all on function public.friends_list(uuid) from public, anon, authenticated;
revoke all on function public.send_message(uuid, uuid, text) from public, anon, authenticated;
revoke all on function public.messages_with(uuid, uuid, integer) from public, anon, authenticated;
grant execute on function public.set_display_name(uuid, text) to service_role;
grant execute on function public.search_players(uuid, text) to service_role;
grant execute on function public.friend_request(uuid, uuid) to service_role;
grant execute on function public.friend_respond(uuid, uuid, boolean) to service_role;
grant execute on function public.friends_list(uuid) to service_role;
grant execute on function public.send_message(uuid, uuid, text) to service_role;
grant execute on function public.messages_with(uuid, uuid, integer) to service_role;
