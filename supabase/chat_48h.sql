-- Chat pictures, and every chat message (text, voice, picture) disappearing after 48 hours.
-- Run once in Supabase: SQL Editor -> New query -> paste all -> Run. Safe to run again.
-- Needs social.sql, social2.sql and social3.sql first. Only the game server (secret key) can call these.

-- pictures in chat: private, small (the app shrinks them first), only the game server hands out links
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('chatpics', 'chatpics', false, 307200, array['image/webp', 'image/jpeg'])
on conflict (id) do update set public = false, file_size_limit = 307200, allowed_mime_types = array['image/webp', 'image/jpeg'];

-- A picture is kept like a voice message: voice_path = 'chatpics:<file>', voice_ms = 0, body = '📷'.
create or replace function public.send_pic_limited(p_from uuid, p_to uuid, p_path text, p_max integer)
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
  insert into messages (from_user, to_user, body, voice_path, voice_ms) values (p_from, p_to, '📷', p_path, 0)
  returning messages.id, messages.created_at into v_id, v_at;
  id := v_id; created_at := v_at;
  return next;
end $$;

create or replace function public.group_send_pic(p_user uuid, p_group uuid, p_path text)
returns table (id bigint, created_at timestamptz, members uuid[])
language plpgsql security definer set search_path = public as $$
declare v_id bigint; v_at timestamptz;
begin
  if not exists (select 1 from group_members gm where gm.group_id = p_group and gm.user_id = p_user) then raise exception 'not_member'; end if;
  insert into group_messages (group_id, from_user, body, voice_path, voice_ms) values (p_group, p_user, '📷', p_path, 0)
  returning group_messages.id, group_messages.created_at into v_id, v_at;
  id := v_id; created_at := v_at;
  members := array(select gm.user_id from group_members gm where gm.group_id = p_group);
  return next;
end $$;

-- Deletes chat older than p_hours and returns the voice / picture files those messages used,
-- so the game server can delete the files too. Called by the server every hour.
create or replace function public.delete_old_chat(p_hours integer)
returns table (path text)
language plpgsql security definer set search_path = public as $$
begin
  return query
    with d1 as (delete from messages m where m.created_at < now() - make_interval(hours => p_hours) returning m.voice_path),
         d2 as (delete from group_messages g where g.created_at < now() - make_interval(hours => p_hours) returning g.voice_path)
    select x.voice_path from (select voice_path from d1 union all select voice_path from d2) x where x.voice_path is not null;
end $$;

revoke all on function public.send_pic_limited(uuid, uuid, text, integer) from public, anon, authenticated;
revoke all on function public.group_send_pic(uuid, uuid, text) from public, anon, authenticated;
revoke all on function public.delete_old_chat(integer) from public, anon, authenticated;
grant execute on function public.send_pic_limited(uuid, uuid, text, integer) to service_role;
grant execute on function public.group_send_pic(uuid, uuid, text) to service_role;
grant execute on function public.delete_old_chat(integer) to service_role;
