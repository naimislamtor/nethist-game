// Wins and games played, for the profile card (see supabase/profile_stats.sql).
// Saving is best effort: a game never waits for it or fails because of it.
import { rpc, walletEnabled } from "./wallet.js";

export type GameName = "ludo" | "chess" | "sholo" | "rong" | "spy";
let warned = false;

/** Only real accounts are counted (not local guests or bots). */
const counted = (id: string) => /^[0-9a-f-]{36}$/i.test(id);

export function recordResults(game: GameName, rows: { user: string; won: boolean }[]) {
  const list = rows.filter((r) => counted(r.user));
  if (!walletEnabled() || list.length === 0) return;
  rpc("record_results", { p_game: game, p_rows: list }).catch((e) => {
    if (!warned) { warned = true; console.error("stats not saved (did you run supabase/profile_stats.sql?)", e.message); }
  });
}
