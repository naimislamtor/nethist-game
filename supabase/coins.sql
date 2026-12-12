-- Coin system for Ludo Online.
-- Run once in Supabase: Dashboard -> SQL Editor -> New query -> paste all -> Run.
-- Safe to run again (it only creates what is missing and replaces the functions).
--
-- Security model:
--  * Players can only READ their own coins/history (RLS).
--  * Nobody can write from the app. Only the game server, using the secret key,
--    can call the functions below (they are not executable by anon/authenticated).

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text,
  coins bigint not null default 0 check (coins >= 0),
  created_at timestamptz not null default now()
);

create table if not exists public.matches (
  id uuid primary key default gen_random_uuid(),
  room_code text not null,
  entry_fee integer not null check (entry_fee >= 0),
  players uuid[] not null,
  pot bigint not null default 0,
  house_fee bigint not null default 0,
  status text not null default 'playing' check (status in ('playing', 'finished', 'refunded')),
  payouts jsonb,
  created_at timestamptz not null default now(),
  finished_at timestamptz
);

create table if not exists public.coin_transactions (
  id bigserial primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  amount bigint not null,
  reason text not null,
  match_id uuid references public.matches (id),
  created_at timestamptz not null default now()
);
create index if not exists coin_transactions_user_idx on public.coin_transactions (user_id, created_at desc);

alter table public.profiles enable row level security;
alter table public.matches enable row level security;
alter table public.coin_transactions enable row level security;

drop policy if exists "read own profile" on public.profiles;
create policy "read own profile" on public.profiles for select to authenticated using (id = auth.uid());
drop policy if exists "read own transactions" on public.coin_transactions;
create policy "read own transactions" on public.coin_transactions for select to authenticated using (user_id = auth.uid());
drop policy if exists "read own matches" on public.matches;
create policy "read own matches" on public.matches for select to authenticated using (auth.uid() = any (players));

-- ---------- functions (game server only) ----------

-- Creates the profile with the 100 coin welcome bonus the first time; returns the balance.
create or replace function public.ensure_profile(p_user uuid, p_name text)
returns bigint language plpgsql security definer set search_path = public as $$
declare v bigint;
begin
  insert into profiles (id, display_name, coins) values (p_user, p_name, 100)
  on conflict (id) do nothing;
  if found then
    insert into coin_transactions (user_id, amount, reason) values (p_user, 100, 'welcome_bonus');
  end if;
  select coins into v from profiles where id = p_user;
  return v;
end $$;

-- Takes coins for something (room fee, rematch fee). Fails if the balance is too low.
create or replace function public.spend_coins(p_user uuid, p_amount integer, p_reason text)
returns bigint language plpgsql security definer set search_path = public as $$
declare v bigint;
begin
  if p_amount <= 0 then raise exception 'bad_amount'; end if;
  update profiles set coins = coins - p_amount where id = p_user and coins >= p_amount returning coins into v;
  if v is null then raise exception 'not_enough_coins:%', p_user; end if;
  insert into coin_transactions (user_id, amount, reason) values (p_user, -p_amount, p_reason);
  return v;
end $$;

-- Charges every player the entry fee, all or nothing. Returns the match id.
create or replace function public.start_match(p_room text, p_fee integer, p_players uuid[])
returns uuid language plpgsql security definer set search_path = public as $$
declare m uuid; u uuid;
begin
  if p_fee <= 0 then raise exception 'bad_amount'; end if;
  insert into matches (room_code, entry_fee, players, pot) values (p_room, p_fee, p_players, p_fee * cardinality(p_players)) returning id into m;
  -- lock in a fixed order so two matches can never deadlock
  for u in select x from unnest(p_players) x order by x loop
    update profiles set coins = coins - p_fee where id = u and coins >= p_fee;
    if not found then raise exception 'not_enough_coins:%', u; end if;
    insert into coin_transactions (user_id, amount, reason, match_id) values (u, -p_fee, 'entry_fee', m);
  end loop;
  return m;
end $$;

-- Pays the prizes. p_payouts = [{"user": uuid, "amount": n}, ...]; the total can never exceed the pot.
create or replace function public.finish_match(p_match uuid, p_payouts jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare r record; total bigint := 0; v_pot bigint; v_players uuid[];
begin
  select pot, players into v_pot, v_players from matches where id = p_match and status = 'playing' for update;
  if v_pot is null then raise exception 'match_not_playing'; end if;
  for r in select (e->>'user')::uuid as u, (e->>'amount')::bigint as a from jsonb_array_elements(p_payouts) e loop
    if r.a < 0 or not (r.u = any (v_players)) then raise exception 'bad_payout'; end if;
    total := total + r.a;
  end loop;
  if total > v_pot then raise exception 'payout_exceeds_pot'; end if;
  for r in select (e->>'user')::uuid as u, (e->>'amount')::bigint as a from jsonb_array_elements(p_payouts) e loop
    if r.a > 0 then
      update profiles set coins = coins + r.a where id = r.u;
      insert into coin_transactions (user_id, amount, reason, match_id) values (r.u, r.a, 'prize', p_match);
    end if;
  end loop;
  update matches set status = 'finished', payouts = p_payouts, house_fee = v_pot - total, finished_at = now() where id = p_match;
end $$;

-- Gives everyone their entry fee back (the server stopped before the match ended).
create or replace function public.refund_match(p_match uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_fee integer; v_players uuid[]; u uuid;
begin
  select entry_fee, players into v_fee, v_players from matches where id = p_match and status = 'playing' for update;
  if v_fee is null then return; end if;
  foreach u in array v_players loop
    update profiles set coins = coins + v_fee where id = u;
    insert into coin_transactions (user_id, amount, reason, match_id) values (u, v_fee, 'refund', p_match);
  end loop;
  update matches set status = 'refunded', finished_at = now() where id = p_match;
end $$;

-- Called when the game server starts: any match still "playing" was lost in a restart.
create or replace function public.refund_unfinished()
returns integer language plpgsql security definer set search_path = public as $$
declare m uuid; n integer := 0;
begin
  for m in select id from matches where status = 'playing' loop
    perform refund_match(m); n := n + 1;
  end loop;
  return n;
end $$;

revoke all on function public.ensure_profile(uuid, text) from public, anon, authenticated;
revoke all on function public.spend_coins(uuid, integer, text) from public, anon, authenticated;
revoke all on function public.start_match(text, integer, uuid[]) from public, anon, authenticated;
revoke all on function public.finish_match(uuid, jsonb) from public, anon, authenticated;
revoke all on function public.refund_match(uuid) from public, anon, authenticated;
revoke all on function public.refund_unfinished() from public, anon, authenticated;
grant execute on function public.ensure_profile(uuid, text) to service_role;
grant execute on function public.spend_coins(uuid, integer, text) to service_role;
grant execute on function public.start_match(text, integer, uuid[]) to service_role;
grant execute on function public.finish_match(uuid, jsonb) to service_role;
grant execute on function public.refund_match(uuid) to service_role;
grant execute on function public.refund_unfinished() to service_role;

-- Let signed-in players read their own rows (the RLS policies above still limit them to their own).
grant select on public.profiles, public.coin_transactions, public.matches to authenticated;
