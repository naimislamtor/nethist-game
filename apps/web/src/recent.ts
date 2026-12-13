import type { GameKind } from "@game/shared";
// The last few games this device played (shown on the home screen).
export type RecentGame = { game: GameKind; at: number; won: boolean; draw?: boolean; detail: string; coins: number };
const KEY = "recentGames";

export function recentGames(): RecentGame[] {
  try { return JSON.parse(localStorage.getItem(KEY) ?? "[]") as RecentGame[]; } catch { return []; }
}
export function addRecent(g: RecentGame) {
  localStorage.setItem(KEY, JSON.stringify([g, ...recentGames()].slice(0, 10)));
}
