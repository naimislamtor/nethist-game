-- Friend limits, "wait for a reply" rule, and group chats.
-- Run once in Supabase: SQL Editor -> New query -> paste all -> Run. Safe to run again.
-- Needs coins.sql and social.sql first. Only the game server (secret key) can call these functions.

-- Guests sign in with a Supabase "anonymous" account so they can keep friends.
alter table public.profiles add column if not exists is_guest boolean not null default false;

-- Guest profiles start with 0 coins (guests play free games only).
create or replace function public.ensure_guest_profile(p_user uuid, p_name text)
returns void language sql security definer set search_path = public as $$
  insert into profiles (id, display_name, coins, is_guest) values (p_user, p_name, 0, true)
  on conflict (id) do update set is_guest = true where profiles.coins = 0;
$$;

-- friends + requests I have sent (requests sent to me do not count)
create or replace function public.friend_count(p_user uuid)
returns integer language sql security definer set search_path = public as $$
  select count(*)::int from friendships
  where requester = p_user or (addressee = p_user and status = 'accepted');
$$;

create or replace function public.friend_limit(p_user uuid, p_guest_limit integer, p_user_limit integer)
returns integer language sql security definer set search_path = public as $$
  select case when coalesce((select is_guest from profiles where id = p_user), false) then p_guest_limit else p_user_limit end;
$$;

-- returns 'sent', 'accepted' or 'exists'; raises limit_me / limit_them when a list is full
create or replace function public.friend_request_limited(p_from uuid, p_to uuid, p_guest_limit integer, p_user_limit integer)
returns text language plpgsql security definer set search_path = public as $$
begin
  if p_from = p_to then raise exception 'self'; end if;
  if exists (select 1 from friendships where requester = p_to and addressee = p_from) then
    if exists (select 1 from friendships where requester = p_to and addressee = p_from and status = 'accepted') then return 'exists'; end if;
    if friend_count(p_from) >= friend_limit(p_from, p_guest_limit, p_user_limit) then raise exception 'limit_me'; end if;
    update friendships set status = 'accepted' where requester = p_to and addressee = p_from;
    return 'accepted';
  end if;
  if exists (select 1 from friendships where requester = p_from and addressee = p_to) then return 'exists'; end if;
  if friend_count(p_from) >= friend_limit(p_from, p_guest_limit, p_user_limit) then raise exception 'limit_me'; end if;
  if friend_count(p_to) >= friend_limit(p_to, p_guest_limit, p_user_limit) then raise exception 'limit_them'; end if;
  insert into friendships (requester, addressee) values (p_from, p_to);
  return 'sent';
end $$;

create or replace function public.friend_accept_limited(p_user uuid, p_other uuid, p_guest_limit integer, p_user_limit integer)
returns void language plpgsql security definer set search_path = public as $$
begin
  if friend_count(p_user) >= friend_limit(p_user, p_guest_limit, p_user_limit) then raise exception 'limit_me'; end if;
  update friendships set status = 'accepted' where requester = p_other and addressee = p_user;
end $$;

-- send a message; at most p_max messages in a row until the other person replies
create or replace function public.send_message_limited(p_from uuid, p_to uuid, p_body text, p_max integer)
returns table (id bigint, created_at timestamptz)
language plpgsql security definer set search_path = public as $$
declare v_id bigint; v_at timestamptz; v_last_reply bigint; v_waiting integer;
begin
  if not exists (select 1 from friendships f where f.status = 'accepted'
                 and ((f.requester = p_from and f.addressee = p_to) or (f.requester = p_to and f.addressee = p_from))) then
    raise exception 'not_friends';
  end if;
  select coalesce(max(m.id), 0) into v_last_reply from messages m where m.from_user = p_to and m.to_user = p_from;
  select count(*) into v_waiting from messages m where m.from_user = p_from and m.to_user = p_to and m.id > v_last_reply;
  if v_waiting >= p_max then raise exception 'wait_reply'; end if;
  insert into messages (from_user, to_user, body) values (p_from, p_to, p_body)
  returning messages.id, messages.created_at into v_id, v_at;
  id := v_id; created_at := v_at;
  return next;
end $$;

-- ---------- groups ----------
create table if not exists public.chat_groups (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 40),
  owner uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create table if not exists public.group_members (
  group_id uuid not null references public.chat_groups (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (group_id, user_id)
);
create index if not exists group_members_user_idx on public.group_members (user_id);
create table if not exists public.group_messages (
  id bigserial primary key,
  group_id uuid not null references public.chat_groups (id) on delete cascade,
  from_user uuid references public.profiles (id) on delete set null,
  body text not null check (char_length(body) between 1 and 500),
  created_at timestamptz not null default now()
);
create index if not exists group_messages_group_idx on public.group_messages (group_id, id desc);

alter table public.chat_groups enable row level security;
alter table public.group_members enable row level security;
alter table public.group_messages enable row level security;
drop policy if exists "members read groups" on public.chat_groups;
create policy "members read groups" on public.chat_groups for select to authenticated
  using (exists (select 1 from public.group_members m where m.group_id = id and m.user_id = auth.uid()));
drop policy if exists "read own memberships" on public.group_members;
create policy "read own memberships" on public.group_members for select to authenticated using (user_id = auth.uid());
drop policy if exists "members read messages" on public.group_messages;
create policy "members read messages" on public.group_messages for select to authenticated
  using (exists (select 1 from public.group_members m where m.group_id = group_messages.group_id and m.user_id = auth.uid()));
grant select on public.chat_groups, public.group_members, public.group_messages to authenticated;

-- members must all be the owner's friends; returns the new group id
create or replace function public.create_group(p_owner uuid, p_name text, p_members uuid[])
returns uuid language plpgsql security definer set search_path = public as $$
declare g uuid; u uuid;
begin
  if cardinality(p_members) < 1 or cardinality(p_members) > 49 then raise exception 'bad_members'; end if;
  foreach u in array p_members loop
    if not exists (select 1 from friendships f where f.status = 'accepted'
                   and ((f.requester = p_owner and f.addressee = u) or (f.requester = u and f.addressee = p_owner))) then
      raise exception 'not_friends';
    end if;
  end loop;
  insert into chat_groups (name, owner) values (trim(p_name), p_owner) returning id into g;
  insert into group_members (group_id, user_id) select g, x from unnest(array_append(p_members, p_owner)) x on conflict do nothing;
  return g;
end $$;

create or replace function public.group_list(p_user uuid)
returns table (id uuid, name text, owner uuid, members jsonb, last_body text, last_from_name text, last_from uuid, last_at timestamptz)
language sql security definer set search_path = public as $$
  select g.id, g.name, g.owner,
    (select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.display_name)) from group_members gm join profiles p on p.id = gm.user_id where gm.group_id = g.id),
    lm.body, lp.display_name, lm.from_user, lm.created_at
  from group_members me
  join chat_groups g on g.id = me.group_id
  left join lateral (select body, from_user, created_at from group_messages where group_id = g.id order by id desc limit 1) lm on true
  left join profiles lp on lp.id = lm.from_user
  where me.user_id = p_user
  order by coalesce(lm.created_at, g.created_at) desc;
$$;

-- returns the message id, time and the member ids (so the server can deliver it)
create or replace function public.group_send(p_user uuid, p_group uuid, p_body text)
returns table (id bigint, created_at timestamptz, members uuid[])
language plpgsql security definer set search_path = public as $$
declare v_id bigint; v_at timestamptz;
begin
  if not exists (select 1 from group_members gm where gm.group_id = p_group and gm.user_id = p_user) then raise exception 'not_member'; end if;
  insert into group_messages (group_id, from_user, body) values (p_group, p_user, p_body)
  returning group_messages.id, group_messages.created_at into v_id, v_at;
  id := v_id; created_at := v_at;
  members := array(select gm.user_id from group_members gm where gm.group_id = p_group);
  return next;
end $$;

create or replace function public.group_history(p_user uuid, p_group uuid, p_limit integer)
returns table (id bigint, from_user uuid, from_name text, body text, created_at timestamptz)
language sql security definer set search_path = public as $$
  select * from (
    select m.id, m.from_user, p.display_name, m.body, m.created_at
    from group_messages m left join profiles p on p.id = m.from_user
    where m.group_id = p_group and exists (select 1 from group_members gm where gm.group_id = p_group and gm.user_id = p_user)
    order by m.id desc limit least(p_limit, 100)
  ) t order by id;
$$;

-- leave a group; returns the members still in it (the group is deleted when it becomes empty)
create or replace function public.group_leave(p_user uuid, p_group uuid)
returns uuid[] language plpgsql security definer set search_path = public as $$
declare left_members uuid[];
begin
  delete from group_members where group_id = p_group and user_id = p_user;
  left_members := array(select user_id from group_members where group_id = p_group);
  if cardinality(left_members) = 0 then delete from chat_groups where id = p_group;
  else update chat_groups set owner = left_members[1] where id = p_group and owner = p_user;
  end if;
  return left_members;
end $$;

revoke all on function public.ensure_guest_profile(uuid, text) from public, anon, authenticated;
revoke all on function public.friend_count(uuid) from public, anon, authenticated;
revoke all on function public.friend_limit(uuid, integer, integer) from public, anon, authenticated;
revoke all on function public.friend_request_limited(uuid, uuid, integer, integer) from public, anon, authenticated;
revoke all on function public.friend_accept_limited(uuid, uuid, integer, integer) from public, anon, authenticated;
revoke all on function public.send_message_limited(uuid, uuid, text, integer) from public, anon, authenticated;
revoke all on function public.create_group(uuid, text, uuid[]) from public, anon, authenticated;
revoke all on function public.group_list(uuid) from public, anon, authenticated;
revoke all on function public.group_send(uuid, uuid, text) from public, anon, authenticated;
revoke all on function public.group_history(uuid, uuid, integer) from public, anon, authenticated;
revoke all on function public.group_leave(uuid, uuid) from public, anon, authenticated;
grant execute on function public.ensure_guest_profile(uuid, text) to service_role;
grant execute on function public.friend_count(uuid) to service_role;
grant execute on function public.friend_limit(uuid, integer, integer) to service_role;
grant execute on function public.friend_request_limited(uuid, uuid, integer, integer) to service_role;
grant execute on function public.friend_accept_limited(uuid, uuid, integer, integer) to service_role;
grant execute on function public.send_message_limited(uuid, uuid, text, integer) to service_role;
grant execute on function public.create_group(uuid, text, uuid[]) to service_role;
grant execute on function public.group_list(uuid) to service_role;
grant execute on function public.group_send(uuid, uuid, text) to service_role;
grant execute on function public.group_history(uuid, uuid, integer) to service_role;
grant execute on function public.group_leave(uuid, uuid) to service_role;
