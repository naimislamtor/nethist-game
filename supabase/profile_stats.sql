-- Player profile cards: wins and games played per game.
-- Run this once in Supabase: SQL Editor -> New query -> paste -> Run. Safe to run again.
-- Needs coins.sql and social.sql first. Only the game server (secret key) can use these.

create table if not exists public.game_results (
  id bigserial primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  game text not null check (game in ('ludo', 'chess', 'sholo', 'rong', 'spy')),
  won boolean not null,
  created_at timestamptz not null default now()
);
create index if not exists game_results_user on public.game_results (user_id, game);
alter table public.game_results enable row level security;
-- no policies: players never read this table directly, the server does

-- Saves one finished game. p_rows = [{"user": "<uuid>", "won": true}, ...]
-- Players without a profile (local guests, bots) are skipped.
create or replace function public.record_results(p_game text, p_rows jsonb)
returns void language sql security definer set search_path = public as $$
  insert into game_results (user_id, game, won)
  select (r->>'user')::uuid, p_game, coalesce((r->>'won')::boolean, false)
  from jsonb_array_elements(p_rows) r
  where exists (select 1 from profiles p where p.id = (r->>'user')::uuid);
$$;

-- What a player sees when tapping someone: name, number, friendship and per-game stats.
create or replace function public.player_card(p_viewer uuid, p_user uuid)
returns jsonb language sql security definer set search_path = public as $$
  select jsonb_build_object(
    'id', p.id,
    'name', p.display_name,
    'playerNo', p.player_no,
    'friend', (
      select case when f.status = 'accepted' then 'friend' when f.requester = p_viewer then 'outgoing' else 'incoming' end
      from friendships f
      where (f.requester = p_viewer and f.addressee = p_user) or (f.requester = p_user and f.addressee = p_viewer)
      limit 1
    ),
    'stats', coalesce((
      select jsonb_agg(jsonb_build_object('game', game, 'played', played, 'wins', wins))
      from (select game, count(*) as played, count(*) filter (where won) as wins
            from game_results where user_id = p_user group by game) s
    ), '[]'::jsonb)
  )
  from profiles p where p.id = p_user;
$$;

revoke all on function public.record_results(text, jsonb) from public, anon, authenticated;
revoke all on function public.player_card(uuid, uuid) from public, anon, authenticated;
grant execute on function public.record_results(text, jsonb) to service_role;
grant execute on function public.player_card(uuid, uuid) to service_role;
