// Ludo rules engine. Pure functions, no randomness inside: the server rolls
// the dice and calls these. The client only draws the state it receives.
//
// Piece position (relative to its own color):
//   -1          in the yard
//   0..50       on the main track (0 = own start square)
//   51..55      own home column
//   56          finished (home)

export type RulesKind = "standard" | "family";
export type GameMode = "single" | "team";
export type LudoSettings = { mode: GameMode; rules: RulesKind; pieces: 4 | 6; seats: 2 | 3 | 4 };

export const YARD = -1;
export const LAST_TRACK = 50;
export const FINISH = 56;
export const START = [0, 13, 26, 39];
/** Star / stop squares (absolute track index). */
export const SAFE = new Set([0, 8, 13, 21, 26, 34, 39, 47]);

export type JorKind = "stop" | "broken";
export type Piece = {
  id: number;
  color: number;
  pos: number;
  /** Higher = arrived later = sits on top. */
  order: number;
  jor: { kind: JorKind; with: number } | null;
};
export type Seat = {
  color: number;
  playerId: string;
  name: string;
  bot: boolean;
  removed: boolean;
  misses: number;
  kajanoLeft: number;
};
export type MoveKind = "out" | "single" | "jor" | "kajano" | "skip";
export type Move = { id: number; kind: MoveKind; color: number; pieces: number[]; from: number; to: number; cuts: number[] };
export type GameEvent =
  | { type: "rolled"; seat: number; dice: number; noMoves: boolean }
  | { type: "threeSixes"; seat: number }
  | { type: "moved"; seat: number; kind: MoveKind; cuts: number; finished: boolean }
  | { type: "removed"; seat: number }
  | { type: "over" };

export type GameState = {
  settings: LudoSettings;
  seats: Seat[];
  pieces: Piece[];
  turn: number;
  phase: "roll" | "move" | "over";
  dice: number | null;
  sixes: number;
  moves: Move[];
  /** Seat indexes of the winner (one seat, or both seats of a team). */
  winners: number[];
  counter: number;
  /** Goes up by one on every dice roll (lets the app play the dice animation). */
  rolls: number;
  event: GameEvent | null;
};

export const COLOR_NAMES = ["লাল", "সবুজ", "হলুদ", "নীল"];

export function validSettings(s: LudoSettings): LudoSettings {
  const seats = s.mode === "team" ? 4 : s.seats;
  const pieces = s.rules === "standard" ? 4 : s.pieces;
  return { mode: s.mode, rules: s.rules, seats, pieces };
}

export function seatColors(n: number): number[] {
  return n === 2 ? [0, 2] : n === 3 ? [0, 1, 2] : [0, 1, 2, 3];
}

export const absSquare = (color: number, rel: number) => (START[color] + rel) % 52;

export function newGame(settings: LudoSettings, players: { playerId: string; name: string; bot: boolean }[]): GameState {
  const s = validSettings(settings);
  const colors = seatColors(s.seats);
  const seats: Seat[] = players.slice(0, s.seats).map((p, i) => ({
    ...p, color: colors[i], removed: false, misses: 0, kajanoLeft: s.rules === "family" ? s.pieces : 0,
  }));
  const pieces: Piece[] = [];
  for (const seat of seats) for (let k = 0; k < s.pieces; k++) pieces.push({ id: pieces.length, color: seat.color, pos: YARD, order: 0, jor: null });
  return { settings: s, seats, pieces, turn: 0, phase: "roll", dice: null, sixes: 0, moves: [], winners: [], counter: 0, rolls: 0, event: null };
}

// ---------- helpers ----------
const seatOfColor = (g: GameState, color: number) => g.seats.findIndex((s) => s.color === color);
export const teamOf = (g: GameState, seat: number) => (g.settings.mode === "team" ? seat % 2 : seat);
const friends = (g: GameState, a: number, b: number) => teamOf(g, seatOfColor(g, a)) === teamOf(g, seatOfColor(g, b));
const allFinished = (g: GameState, color: number) => g.pieces.every((p) => p.color !== color || p.pos === FINISH);

/** Colors the seat moves this turn (in team play, the partner's once your own are all home). */
export function controlledColors(g: GameState, seat: number): number[] {
  const own = g.seats[seat].color;
  if (g.settings.mode === "team" && allFinished(g, own)) {
    const partner = g.seats[(seat + 2) % 4];
    if (partner) return [partner.color];
  }
  return [own];
}

const onTrack = (p: Piece) => p.pos >= 0 && p.pos <= LAST_TRACK;
const piecesAtAbs = (g: GameState, abs: number) => g.pieces.filter((p) => onTrack(p) && absSquare(p.color, p.pos) === abs);
const top = (ps: Piece[]) => ps.reduce<Piece | null>((a, b) => (!a || b.order > a.order ? b : a), null);

type MoverKind = "single" | JorKind;

/** Can a mover pass over this square without stopping? */
function canPass(g: GameState, color: number, abs: number): boolean {
  if (g.settings.rules !== "family") return true;
  // Family: an opponent stop-jor blocks the road for everyone.
  return !piecesAtAbs(g, abs).some((p) => !friends(g, p.color, color) && p.jor?.kind === "stop");
}

/** Can the mover land here, and whom does it cut? */
function landing(g: GameState, color: number, kind: MoverKind, abs: number): { ok: boolean; cuts: number[] } {
  const opp = piecesAtAbs(g, abs).filter((p) => !friends(g, p.color, color));
  if (g.settings.rules === "standard") {
    if (SAFE.has(abs)) return { ok: true, cuts: [] };
    const byColor = new Map<number, Piece[]>();
    for (const p of opp) byColor.set(p.color, [...(byColor.get(p.color) ?? []), p]);
    if ([...byColor.values()].some((ps) => ps.length >= 2)) return { ok: false, cuts: [] }; // block
    return { ok: true, cuts: opp.map((p) => p.id) };
  }
  // ---- family ----
  const oppStop = opp.filter((p) => p.jor?.kind === "stop");
  const oppBroken = opp.filter((p) => p.jor?.kind === "broken");
  const oppSingles = opp.filter((p) => !p.jor);
  const pair = (p: Piece | null) => (p ? [p.id, p.jor!.with] : []);
  if (SAFE.has(abs)) {
    // Nobody is cut on a stop; only a stop-jor may share a stop with an opponent stop-jor.
    if (oppStop.length && kind !== "stop") return { ok: false, cuts: [] };
    return { ok: true, cuts: [] };
  }
  if (kind === "single") {
    if (oppStop.length) return { ok: false, cuts: [] };
    const t = top(oppSingles);
    return { ok: true, cuts: t ? [t.id] : [] };
  }
  if (kind === "stop") {
    if (oppStop.length) return { ok: true, cuts: pair(top(oppStop)) };
    const t = top(oppSingles);
    return { ok: true, cuts: t ? [t.id] : [] };
  }
  // broken jor
  if (oppStop.length) return { ok: false, cuts: [] };
  if (oppBroken.length) return { ok: true, cuts: pair(top(oppBroken)) };
  const t = top(oppSingles);
  return { ok: true, cuts: t ? [t.id] : [] };
}

function pathClear(g: GameState, color: number, from: number, to: number): boolean {
  for (let rel = Math.max(from + 1, 0); rel < to && rel <= LAST_TRACK; rel++) {
    if (!canPass(g, color, absSquare(color, rel))) return false;
  }
  return true;
}

/** A stop-jor is locked together until it stands on a stop or inside the home column. */
const stopJorLocked = (p: Piece) => p.jor?.kind === "stop" && p.pos <= LAST_TRACK && !SAFE.has(absSquare(p.color, p.pos));

export function legalMoves(g: GameState): Move[] {
  const d = g.dice;
  if (d == null || g.phase === "over") return [];
  const family = g.settings.rules === "family";
  const out: Move[] = [];
  const seen = new Set<string>();
  const add = (m: Omit<Move, "id">) => {
    const key = `${m.kind}:${m.color}:${m.from}:${m.to}:${m.pieces.length}`;
    if (seen.has(key)) return;
    seen.add(key);
    out.push({ ...m, id: out.length });
  };

  for (const color of controlledColors(g, g.turn)) {
    const mine = g.pieces.filter((p) => p.color === color);
    const owner = g.seats[seatOfColor(g, color)];

    // bring a piece out with a 6
    if (d === 6) {
      const yardPiece = mine.find((p) => p.pos === YARD);
      const land = landing(g, color, "single", START[color]);
      if (yardPiece && land.ok) add({ kind: "out", color, pieces: [yardPiece.id], from: YARD, to: 0, cuts: land.cuts });
      // Family "kajano": take a finished piece back to the start and play it again
      const done = mine.find((p) => p.pos === FINISH);
      if (family && done && owner.kajanoLeft > 0 && land.ok && !allFinished(g, color)) {
        add({ kind: "kajano", color, pieces: [done.id], from: FINISH, to: 0, cuts: land.cuts });
      }
    }

    // move one piece (family: odd rolls allow only this)
    for (const p of mine) {
      if (p.pos < 0 || p.pos >= FINISH || stopJorLocked(p)) continue;
      const to = p.pos + d;
      if (to > FINISH || !pathClear(g, color, p.pos, to)) continue;
      let cuts: number[] = [];
      if (to <= LAST_TRACK) {
        const land = landing(g, color, "single", absSquare(color, to));
        if (!land.ok) continue;
        cuts = land.cuts;
      }
      add({ kind: "single", color, pieces: [p.id], from: p.pos, to, cuts });
    }

    // Family: move two pieces together (jor) by half the roll, only on even rolls
    if (family && d % 2 === 0) {
      const pairs: [Piece, Piece][] = [];
      const used = new Set<number>();
      for (const p of mine) {
        if (p.jor && !used.has(p.id)) {
          const q = mine.find((x) => x.id === p.jor!.with);
          if (q && q.pos === p.pos) { pairs.push([p, q]); used.add(p.id); used.add(q.id); }
        }
      }
      const bySquare = new Map<number, Piece[]>();
      for (const p of mine) if (p.pos >= 0 && p.pos < FINISH && !used.has(p.id)) bySquare.set(p.pos, [...(bySquare.get(p.pos) ?? []), p]);
      for (const ps of bySquare.values()) if (ps.length >= 2) pairs.push([ps[0], ps[1]]);

      for (const [a, b] of pairs) {
        const from = a.pos;
        const fromStop = from <= LAST_TRACK && SAFE.has(absSquare(color, from));
        const kind: JorKind = fromStop || a.jor?.kind === "stop" ? "stop" : "broken";
        const to = from + d / 2;
        if (to > FINISH || !pathClear(g, color, from, to)) continue;
        let cuts: number[] = [];
        if (to <= LAST_TRACK) {
          const land = landing(g, color, kind, absSquare(color, to));
          if (!land.ok) continue;
          cuts = land.cuts;
        }
        add({ kind: "jor", color, pieces: [a.id, b.id], from, to, cuts });
      }
    }
  }
  // Kajano is optional: whenever it is offered, the player may also skip it.
  if (out.some((m) => m.kind === "kajano") && !out.some((m) => m.kind !== "kajano")) {
    out.push({ id: out.length, kind: "skip", color: out[0].color, pieces: [], from: 0, to: 0, cuts: [] });
  }
  return out;
}

function nextTurn(g: GameState) {
  g.sixes = 0;
  g.moves = [];
  g.phase = "roll";
  for (let i = 1; i <= g.seats.length; i++) {
    const t = (g.turn + i) % g.seats.length;
    if (!g.seats[t].removed) { g.turn = t; return; }
  }
}

/** Apply a dice roll (the server picks the number). */
export function applyRoll(g: GameState, dice: number): GameState {
  if (g.phase !== "roll") return g;
  g.dice = dice;
  g.rolls++;
  g.sixes = dice === 6 ? g.sixes + 1 : 0;
  if (g.sixes === 3) {
    g.event = { type: "threeSixes", seat: g.turn };
    nextTurn(g);
    return g;
  }
  g.moves = legalMoves(g);
  g.event = { type: "rolled", seat: g.turn, dice, noMoves: g.moves.length === 0 };
  if (g.moves.length === 0) nextTurn(g);
  else g.phase = "move";
  return g;
}

export function applyMove(g: GameState, moveId: number): GameState {
  const m = g.moves.find((x) => x.id === moveId);
  if (g.phase !== "move" || !m) return g;
  const seat = g.turn;
  g.counter++;
  if (m.kind === "skip") { g.moves = []; g.phase = "roll"; g.event = { type: "moved", seat, kind: "skip", cuts: 0, finished: false }; return g; }
  const moved = m.pieces.map((id) => g.pieces[id]);

  if (m.kind === "kajano") g.seats[seatOfColor(g, m.color)].kajanoLeft--;

  // moving one piece out of a jor breaks the jor
  if (m.pieces.length === 1) {
    const p = moved[0];
    if (p.jor) { const q = g.pieces[p.jor.with]; if (q.jor?.with === p.id) q.jor = null; p.jor = null; }
  }
  for (const p of moved) { p.pos = m.to; p.order = g.counter; }

  if (m.kind === "jor") {
    const [a, b] = moved;
    const fromStop = m.from <= LAST_TRACK && SAFE.has(absSquare(m.color, m.from));
    const kind: JorKind = fromStop || a.jor?.kind === "stop" ? "stop" : "broken";
    if (m.to === FINISH) { a.jor = null; b.jor = null; }
    else { a.jor = { kind, with: b.id }; b.jor = { kind, with: a.id }; }
  }
  for (const id of m.cuts) { const c = g.pieces[id]; c.pos = YARD; c.jor = null; c.order = 0; }

  const finished = m.to === FINISH;
  g.event = { type: "moved", seat, kind: m.kind, cuts: m.cuts.length, finished };

  // winner?
  const team = teamOf(g, seat);
  const teamSeats = g.seats.map((_, i) => i).filter((i) => teamOf(g, i) === team);
  if (teamSeats.every((i) => allFinished(g, g.seats[i].color))) {
    g.winners = teamSeats;
    g.phase = "over";
    g.moves = [];
    return g;
  }

  const extra = g.dice === 6 || m.cuts.length > 0 || finished;
  g.moves = [];
  if (extra) g.phase = "roll";
  else nextTurn(g);
  return g;
}

/** Remove a player (left or timed out 3 times). Ends the game if only one side is left. */
export function removeSeat(g: GameState, seat: number): GameState {
  if (g.phase === "over" || g.seats[seat].removed) return g;
  g.seats[seat].removed = true;
  g.event = { type: "removed", seat };
  const teamsLeft = new Set(g.seats.map((s, i) => (s.removed ? -1 : teamOf(g, i))).filter((t) => t >= 0));
  if (teamsLeft.size <= 1) {
    const t = [...teamsLeft][0];
    g.winners = g.seats.map((_, i) => i).filter((i) => teamOf(g, i) === t && !g.seats[i].removed);
    g.phase = "over";
    g.moves = [];
    return g;
  }
  if (g.turn === seat) nextTurn(g);
  return g;
}

/** Simple choice used for bots and for a player whose time ran out. */
export function autoMove(g: GameState): Move | null {
  let best: Move | null = null;
  let bestScore = -Infinity;
  for (const m of g.moves) {
    const score = m.cuts.length * 100 + (m.to === FINISH ? 60 : 0) + (m.kind === "out" ? 40 : 0) + (m.kind === "kajano" ? -50 : 0) + (m.kind === "skip" ? -40 : 0) + m.to + Math.random();
    if (score > bestScore) { bestScore = score; best = m; }
  }
  return best;
}
