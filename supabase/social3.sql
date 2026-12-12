-- Voice messages and profile pictures.
-- Run once in Supabase: SQL Editor -> New query -> paste all -> Run. Safe to run again.
-- Needs social.sql and social2.sql first. Only the game server (secret key) can call these functions.

-- ---------- storage ----------
-- profile pictures: public (anyone can see a picture), small webp/jpeg only
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', true, 512000, array['image/webp', 'image/jpeg'])
on conflict (id) do update set public = true, file_size_limit = 512000, allowed_mime_types = array['image/webp', 'image/jpeg'];
-- voice messages: private, only the game server hands out short-lived links
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('voice', 'voice', false, 5242880, array['audio/webm', 'audio/ogg', 'audio/mp4', 'audio/mpeg', 'audio/aac'])
on conflict (id) do update set public = false, file_size_limit = 5242880;

-- ---------- voice in messages ----------
alter table public.messages add column if not exists voice_path text;
alter table public.messages add column if not exists voice_ms integer;
alter table public.group_messages add column if not exists voice_path text;
alter table public.group_messages add column if not exists voice_ms integer;

-- one-to-one voice message, same "wait for a reply" rule as text
create or replace function public.send_voice_limited(p_from uuid, p_to uuid, p_path text, p_ms integer, p_max integer)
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
  insert into messages (from_user, to_user, body, voice_path, voice_ms) values (p_from, p_to, '🎤', p_path, p_ms)
  returning messages.id, messages.created_at into v_id, v_at;
  id := v_id; created_at := v_at;
  return next;
end $$;

create or replace function public.messages_with_voice(p_user uuid, p_other uuid, p_limit integer)
returns table (id bigint, from_user uuid, body text, created_at timestamptz, voice_path text, voice_ms integer)
language sql security definer set search_path = public as $$
  select * from (
    select m.id, m.from_user, m.body, m.created_at, m.voice_path, m.voice_ms from messages m
    where least(m.from_user, m.to_user) = least(p_user, p_other) and greatest(m.from_user, m.to_user) = greatest(p_user, p_other)
    order by m.id desc limit least(p_limit, 100)
  ) t order by id;
$$;

create or replace function public.group_send_voice(p_user uuid, p_group uuid, p_path text, p_ms integer)
returns table (id bigint, created_at timestamptz, members uuid[])
language plpgsql security definer set search_path = public as $$
declare v_id bigint; v_at timestamptz;
begin
  if not exists (select 1 from group_members gm where gm.group_id = p_group and gm.user_id = p_user) then raise exception 'not_member'; end if;
  insert into group_messages (group_id, from_user, body, voice_path, voice_ms) values (p_group, p_user, '🎤', p_path, p_ms)
  returning group_messages.id, group_messages.created_at into v_id, v_at;
  id := v_id; created_at := v_at;
  members := array(select gm.user_id from group_members gm where gm.group_id = p_group);
  return next;
end $$;

create or replace function public.group_history_voice(p_user uuid, p_group uuid, p_limit integer)
returns table (id bigint, from_user uuid, from_name text, body text, created_at timestamptz, voice_path text, voice_ms integer)
language sql security definer set search_path = public as $$
  select * from (
    select m.id, m.from_user, p.display_name, m.body, m.created_at, m.voice_path, m.voice_ms
    from group_messages m left join profiles p on p.id = m.from_user
    where m.group_id = p_group and exists (select 1 from group_members gm where gm.group_id = p_group and gm.user_id = p_user)
    order by m.id desc limit least(p_limit, 100)
  ) t order by id;
$$;

revoke all on function public.send_voice_limited(uuid, uuid, text, integer, integer) from public, anon, authenticated;
revoke all on function public.messages_with_voice(uuid, uuid, integer) from public, anon, authenticated;
revoke all on function public.group_send_voice(uuid, uuid, text, integer) from public, anon, authenticated;
revoke all on function public.group_history_voice(uuid, uuid, integer) from public, anon, authenticated;
grant execute on function public.send_voice_limited(uuid, uuid, text, integer, integer) to service_role;
grant execute on function public.messages_with_voice(uuid, uuid, integer) to service_role;
grant execute on function public.group_send_voice(uuid, uuid, text, integer) to service_role;
grant execute on function public.group_history_voice(uuid, uuid, integer) to service_role;
