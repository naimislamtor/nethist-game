// রঙবেরঙ: a colour-and-number matching card game for 2-6 players (our own design).
// Play a card that matches the top card's colour or number/symbol, or a wild card.
// Skip, reverse, +2, wild (pick a colour) and wild +4. Say "এক!" when you're down to one card,
// or anyone can catch you and you draw 2. First to empty their hand wins.

export const RONG_COLORS = ["r", "y", "g", "b"] as const;
export type RongColor = (typeof RONG_COLORS)[number];
export type RongValue = "0" | "1" | "2" | "3" | "4" | "5" | "6" | "7" | "8" | "9" | "skip" | "rev" | "d2" | "wild" | "w4";
export type RongCard = { id: number; c: RongColor | "w"; v: RongValue };

export const RONG_MAX_PLAYERS = 6;
export const RONG_HAND = 7;
/** time for one turn */
export const RONG_TURN_MS = 20_000;
/** a disconnected player's turn is played for them after this */
export const RONG_AWAY_MS = 4_000;
export const RONG_CATCH_PENALTY = 2;

/** 108 cards: per colour one 0, two each of 1-9, skip, reverse, +2; four wild, four wild +4. */
export function rongDeck(): RongCard[] {
  const out: RongCard[] = [];
  let id = 0;
  for (const c of RONG_COLORS) {
    out.push({ id: id++, c, v: "0" });
    for (const v of ["1", "2", "3", "4", "5", "6", "7", "8", "9", "skip", "rev", "d2"] as const) {
      out.push({ id: id++, c, v }, { id: id++, c, v });
    }
  }
  for (let i = 0; i < 4; i++) out.push({ id: id++, c: "w", v: "wild" }, { id: id++, c: "w", v: "w4" });
  return out;
}

export const rongCanPlay = (card: RongCard, top: RongCard, color: RongColor) =>
  card.c === "w" || card.c === color || card.v === top.v;

export type RongEvent =
  | { kind: "start" }
  | { kind: "play"; by: string; card: RongCard; color: RongColor }
  | { kind: "draw"; by: string; n: number; forced: boolean }
  | { kind: "pass"; by: string }
  | { kind: "call"; by: string }
  | { kind: "caught"; by: string; who: string }
  | { kind: "timeout"; by: string }
  | { kind: "left"; by: string; name: string }
  /** the next player took the Wild +4 and drew 4 */
  | { kind: "w4take"; by: string }
  /** the next player challenged a Wild +4: won = the +4 was played while holding the colour on the table */
  | { kind: "w4challenge"; by: string; who: string; won: boolean };

export type RongView = {
  code: string;
  hostId: string;
  visibility: "public" | "private";
  status: "waiting" | "playing" | "over";
  players: { id: string; name: string; connected: boolean; count: number; called: boolean }[];
  /** my cards */
  hand: RongCard[];
  top: RongCard | null;
  color: RongColor | null;
  /** index into players */
  turn: number;
  dir: 1 | -1;
  deck: number;
  /** the card I just drew and may still play (only for the player whose turn it is) */
  drawn: number | null;
  /** ms left in the current turn when this was sent */
  turnLeft: number;
  /** players down to one card who haven't said "এক!" */
  catchable: string[];
  last: (RongEvent & { seq: number }) | null;
  winner: string | null;
  /** chat isn't kept: messages arrive as "rongSay" and float across the screen once */
  chat: { from: string; name: string; text: string; at: number }[];
  game: number;
  /** A Wild +4 was just played: the next player may take the 4 cards or challenge it.
   *  Challenge: if the player held a card of the colour on the table, THEY draw 4 instead;
   *  if not, the challenger draws 6. */
  w4: { by: string; victim: string } | null;
};
/** seconds the next player has to take or challenge a Wild +4 */
export const RONG_W4_MS = 10_000;

export type PublicRong = { code: string; host: string; players: number };
