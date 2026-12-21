// Ludo rules engine. Pure functions, no randomness inside: the server rolls
// the dice and calls these. The client only draws the state it receives.
//
// Piece position (relative to its own color):
//   -1          in the yard
//   0..50       on the main track (0 = own start square)
//   51          the track square just before the start (only reached after kajano)
//   52..56      own home column
//   57          finished ("otha": the piece is out of the game)

export type RulesKind = "standard" | "family";
export type GameMode = "single" | "team";
export type LudoSettings = { mode: GameMode; rules: RulesKind; pieces: 4 | 6; seats: 2 | 3 | 4 | 6 };

export const YARD = -1;
export const LAST_TRACK = 50;
export const BEFORE_START = 51;
export const HOME_FIRST = 52;
export const FINISH = 57;
export const START = [0, 13, 26, 39];
/** Star / stop squares (absolute track index) in classic rules. Family rules: see G4F. */
export const SAFE = new Set([0, 8, 13, 21, 26, 34, 39, 47]);

export type JorKind = "stop" | "broken";
export type Piece = {
  id: number;
  color: number;
  pos: number;
  /** Higher = arrived later = sits on top. */
  order: number;
  jor: { kind: JorKind; with: number } | null;
  /** Family: pushed back out of the home column ("kajano"). It must go once round the
   *  board, past its own start square, before it may enter the home column again. */
  lap?: boolean;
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
export type Move = {
  id: number; kind: MoveKind; color: number; pieces: number[]; from: number; to: number; cuts: number[];
  /** Squares the piece(s) pass through, ending at `to`. */
  path: number[];
};
export type GameEvent =
  | { type: "rolled"; seat: number; dice: number; noMoves: boolean }
  | { type: "threeSixes"; seat: number }
  | { type: "moved"; seat: number; kind: MoveKind; cuts: number; finished: boolean }
  | { type: "removed"; seat: number }
  | { type: "placed"; seat: number; place: number }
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
  /** Single play: seats in the order they got all their pieces home (1st, 2nd, …). The game goes on until one is left. */
  places?: number[];
  counter: number;
  /** Goes up by one on every dice roll (lets the app play the dice animation). */
  rolls: number;
  /** The last move's pieces and the squares they passed (for the hop animation). */
  lastPath: { pieces: number[]; path: number[] } | null;
  event: GameEvent | null;
};

export const COLOR_NAMES = ["Red", "Green", "Yellow", "Blue", "Purple", "Orange"];

// ---------- board size ----------
// The 4-player board has 52 track squares (13 per colour). The 6-player board (single play,
// standard rules only) has 78 (13 per colour). Positions stay relative to the piece's own
// colour as described at the top; only the numbers grow with the track.
export type Geometry = { colors: number; track: number; last: number; before: number; home: number; fin: number; start: number[]; safe: Set<number> };
export function geometry(colors: 4 | 6): Geometry {
  const track = colors * 13;
  const start = Array.from({ length: colors }, (_, i) => i * 13);
  return { colors, track, last: track - 2, before: track - 1, home: track, fin: track + 5, start, safe: new Set(start.flatMap((s) => [s, s + 8])) };
}
export const G4 = geometry(4), G6 = geometry(6);
/** Family rules: only the four start squares are stars / stops; the other four are plain squares. */
export const G4F: Geometry = { ...G4, safe: new Set(G4.start) };
export const geometryOf = (g: { settings: { seats: number; rules: RulesKind } }) => (g.settings.seats === 6 ? G6 : g.settings.rules === "family" ? G4F : G4);
/** The engine works on one game at a time (all synchronous): each entry point sets the board first. */
let G: Geometry = G4;
function use(g: GameState) { G = geometryOf(g); }
const absOf = (color: number, rel: number) => (G.start[color] + rel) % G.track;
/** Where a piece's position is on the shared track, for this game's board. */
export const absFor = (g: GameState, color: number, rel: number) => { const geo = geometryOf(g); return (geo.start[color] + rel) % geo.track; };

export function validSettings(s: LudoSettings): LudoSettings {
  // 6 players: single play with standard rules only
  if (s.seats === 6) return { mode: "single", rules: "standard", seats: 6, pieces: 4 };
  const seats = s.mode === "team" ? 4 : s.seats;
  const pieces = s.rules === "standard" ? 4 : s.pieces;
  return { mode: s.mode, rules: s.rules, seats, pieces };
}

export function seatColors(n: number): number[] {
  return n === 2 ? [0, 2] : n === 3 ? [0, 1, 2] : n === 6 ? [0, 1, 2, 3, 4, 5] : [0, 1, 2, 3];
}

export const absSquare = (color: number, rel: number) => (START[color] + rel) % 52;

/** Two-player rooms: each player may pick their own colour (any two different colours). */
export function validColors(n: number, picked?: number[] | null): number[] {
  const def = seatColors(n);
  if (n !== 2 || !picked || picked.length !== 2) return def;
  const [a, b] = picked;
  return [a, b].every((c) => Number.isInteger(c) && c >= 0 && c <= 3) && a !== b ? [a, b] : def;
}

export function newGame(settings: LudoSettings, players: { playerId: string; name: string; bot: boolean }[], picked?: number[] | null): GameState {
  const s = validSettings(settings);
  const colors = validColors(s.seats, picked);
  const seats: Seat[] = players.slice(0, s.seats).map((p, i) => ({
    ...p, color: colors[i], removed: false, misses: 0, kajanoLeft: s.rules === "family" ? s.pieces : 0,
  }));
  const pieces: Piece[] = [];
  for (const seat of seats) for (let k = 0; k < s.pieces; k++) pieces.push({ id: pieces.length, color: seat.color, pos: YARD, order: 0, jor: null });
  return { settings: s, seats, pieces, turn: 0, phase: "roll", dice: null, sixes: 0, moves: [], winners: [], places: [], counter: 0, rolls: 0, lastPath: null, event: null };
}

// ---------- helpers ----------
const seatOfColor = (g: GameState, color: number) => g.seats.findIndex((s) => s.color === color);
export const teamOf = (g: GameState, seat: number) => (g.settings.mode === "team" ? seat % 2 : seat);
const friends = (g: GameState, a: number, b: number) => teamOf(g, seatOfColor(g, a)) === teamOf(g, seatOfColor(g, b));
const allFinished = (g: GameState, color: number) => g.pieces.every((p) => p.color !== color || p.pos === G.fin);

/** Colors the seat moves this turn (in team play, the partner's once your own are all home). */
export function controlledColors(g: GameState, seat: number): number[] {
  use(g);
  const own = g.seats[seat].color;
  if (g.settings.mode === "team" && allFinished(g, own)) {
    const partner = g.seats[(seat + 2) % 4];
    if (partner) return [partner.color];
  }
  return [own];
}

const onTrack = (p: Piece) => p.pos >= 0 && p.pos <= G.before;
const isTrack = (pos: number) => pos >= 0 && pos <= G.before;
const inColumn = (pos: number) => pos >= G.home && pos < G.fin;

/** Next square going forward. */
export function stepForward(pos: number): number {
  if (pos === G.last) return G.home;
  if (pos === G.before) return 0;
  return pos + 1;
}
/** Squares passed when moving forward `n`, or null if it would overshoot home.
 *  `lap`: the piece was pushed back (kajano) and must pass its start square before going home. */
export function forwardPath(from: number, n: number, lap = false): number[] | null {
  const path: number[] = [];
  let cur = from;
  for (let i = 0; i < n; i++) {
    if (cur >= G.fin) return null;
    cur = lap && cur === G.last ? G.before : stepForward(cur);
    if (cur === 0) lap = false;
    path.push(cur);
  }
  return path;
}

/** Family: once any of a seat's pieces is home ("otha"), that seat can't push back any more. */
export function kajanoOff(g: GameState, seat: number): boolean {
  use(g);
  const color = g.seats[seat].color;
  return g.pieces.some((p) => p.color === color && p.pos === G.fin);
}
/** Kajano: down the home column, out onto the track, then on round the board again (never backwards along it). */
export function kajanoPath(from: number, n: number): number[] {
  const path: number[] = [];
  let cur = from;
  for (let i = 0; i < n; i++) {
    if (cur > G.home) cur--;
    else if (cur === G.home) cur = G.last;
    else if (cur === G.last) cur = G.before;
    else cur = stepForward(cur);
    path.push(cur);
  }
  return path;
}
const piecesAtAbs = (g: GameState, abs: number) => g.pieces.filter((p) => onTrack(p) && absOf(p.color, p.pos) === abs);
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
    if (G.safe.has(abs)) return { ok: true, cuts: [] };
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
  if (G.safe.has(abs)) {
    // Nobody is cut on a stop; only a stop-jor may share a stop with an opponent stop-jor.
    if (oppStop.length && kind !== "stop") return { ok: false, cuts: [] };
    return { ok: true, cuts: [] };
  }
  if (kind === "single") {
    if (oppStop.length) return { ok: false, cuts: [] };
    const t = top(oppSingles);
    return { ok: true, cuts: t ? [t.id] : [] };
  }
  // a jor landing on single pieces cuts the top two of them
  const topTwo = oppSingles.slice().sort((x, y) => y.order - x.order).slice(0, 2).map((p) => p.id);
  if (kind === "stop") {
    if (oppStop.length) return { ok: true, cuts: pair(top(oppStop)) };
    return { ok: true, cuts: topTwo };
  }
  // broken jor
  if (oppStop.length) return { ok: false, cuts: [] };
  if (oppBroken.length) return { ok: true, cuts: pair(top(oppBroken)) };
  return { ok: true, cuts: topTwo };
}

/** Every square passed (not the last one) must be passable. */
function pathClear(g: GameState, color: number, path: number[]): boolean {
  for (const pos of path.slice(0, -1)) if (isTrack(pos) && !canPass(g, color, absOf(color, pos))) return false;
  return true;
}

/** A stop-jor is locked together until it stands on a stop or inside the home column. */
const stopJorLocked = (p: Piece) => p.jor?.kind === "stop" && isTrack(p.pos) && !G.safe.has(absOf(p.color, p.pos));

export function legalMoves(g: GameState): Move[] {
  use(g);
  const d = g.dice;
  if (d == null || g.phase === "over") return [];
  const family = g.settings.rules === "family";
  const out: Move[] = [];
  const seen = new Set<string>();
  const add = (m: Omit<Move, "id">) => {
    const key = `${m.kind}:${m.color}:${m.from}:${m.pieces.length}`;
    if (seen.has(key)) return;
    seen.add(key);
    out.push({ ...m, id: out.length });
  };

  for (const color of controlledColors(g, g.turn)) {
    const mine = g.pieces.filter((p) => p.color === color);
    const owner = g.seats[seatOfColor(g, color)];
    const canNotKajano = kajanoOff(g, seatOfColor(g, color));

    // bring a piece out with a 6
    if (d === 6) {
      const yardPiece = mine.find((p) => p.pos === YARD);
      const land = landing(g, color, "single", G.start[color]);
      if (yardPiece && land.ok) add({ kind: "out", color, pieces: [yardPiece.id], from: YARD, to: 0, cuts: land.cuts, path: [0] });
    }

    // where a mover may end up: checks passing and landing; null = not allowed
    const tryPath = (kind: MoverKind, path: number[] | null): { to: number; cuts: number[]; path: number[] } | null => {
      if (!path || path.length === 0 || !pathClear(g, color, path)) return null;
      const to = path[path.length - 1];
      if (!isTrack(to)) return { to, cuts: [], path };
      const land = landing(g, color, kind, absOf(color, to));
      return land.ok ? { to, cuts: land.cuts, path } : null;
    };

    // move one piece (family: odd rolls allow only this). Reaching 57 = "otha".
    for (const p of mine) {
      if (p.pos < 0 || p.pos >= G.fin || stopJorLocked(p)) continue;
      const r = tryPath("single", forwardPath(p.pos, d, p.lap));
      if (r) add({ kind: "single", color, pieces: [p.id], from: p.pos, ...r });
      // Family "kajano": from inside the home column, go back down instead of up
      if (family && inColumn(p.pos) && owner.kajanoLeft >= 1 && !canNotKajano) {
        const k = tryPath("single", kajanoPath(p.pos, d));
        if (k) add({ kind: "kajano", color, pieces: [p.id], from: p.pos, ...k });
      }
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
      const bySquare = new Map<string, Piece[]>();
      // two pieces on one square move together only if both still owe a lap, or neither does
      for (const p of mine) if (p.pos >= 0 && p.pos < G.fin && !used.has(p.id)) { const k = `${p.pos}:${p.lap ? 1 : 0}`; bySquare.set(k, [...(bySquare.get(k) ?? []), p]); }
      for (const ps of bySquare.values()) if (ps.length >= 2) pairs.push([ps[0], ps[1]]);

      for (const [a, b] of pairs) {
        const from = a.pos;
        const fromStop = isTrack(from) && G.safe.has(absOf(color, from));
        const kind: JorKind = fromStop || a.jor?.kind === "stop" ? "stop" : "broken";
        const r = tryPath(kind, forwardPath(from, d / 2, a.lap));
        if (r) add({ kind: "jor", color, pieces: [a.id, b.id], from, ...r });
        if (inColumn(from) && owner.kajanoLeft >= 2 && !canNotKajano) {
          const k = tryPath(kind, kajanoPath(from, d / 2));
          if (k) add({ kind: "kajano", color, pieces: [a.id, b.id], from, ...k });
        }
      }
    }
  }
  // Kajano is optional: whenever it is offered, the player may also skip it.
  if (out.some((m) => m.kind === "kajano") && !out.some((m) => m.kind !== "kajano")) {
    out.push({ id: out.length, kind: "skip", color: out[0].color, pieces: [], from: 0, to: 0, cuts: [], path: [] });
  }
  return out;
}

function nextTurn(g: GameState) {
  g.sixes = 0;
  g.moves = [];
  g.phase = "roll";
  for (let i = 1; i <= g.seats.length; i++) {
    const t = (g.turn + i) % g.seats.length;
    if (!g.seats[t].removed && !(g.places ?? []).includes(t)) { g.turn = t; return; }
  }
}

/** Apply a dice roll (the server picks the number). */
export function applyRoll(g: GameState, dice: number): GameState {
  use(g);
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
  use(g);
  const m = g.moves.find((x) => x.id === moveId);
  if (g.phase !== "move" || !m) return g;
  const seat = g.turn;
  g.counter++;
  if (m.kind === "skip") { g.lastPath = null; g.moves = []; g.phase = "roll"; g.event = { type: "moved", seat, kind: "skip", cuts: 0, finished: false }; return g; }
  const moved = m.pieces.map((id) => g.pieces[id]);

  if (m.kind === "kajano") g.seats[seatOfColor(g, m.color)].kajanoLeft -= m.pieces.length;
  g.lastPath = { pieces: m.pieces, path: m.path };

  // moving one piece out of a jor breaks the jor
  if (m.pieces.length === 1) {
    const p = moved[0];
    if (p.jor) { const q = g.pieces[p.jor.with]; if (q.jor?.with === p.id) q.jor = null; p.jor = null; }
  }
  for (const p of moved) {
    p.pos = m.to; p.order = g.counter;
    // pushed back onto the board: must go round once more. Passing the start square pays that off.
    if (m.kind === "kajano") p.lap = isTrack(m.to) && !m.path.includes(0);
    else if (p.lap && m.path.includes(0)) p.lap = false;
  }

  if (m.pieces.length === 2) {
    const [a, b] = moved;
    const fromStop = isTrack(m.from) && G.safe.has(absOf(m.color, m.from));
    const kind: JorKind = fromStop || a.jor?.kind === "stop" ? "stop" : "broken";
    if (m.to === G.fin) { a.jor = null; b.jor = null; }
    else { a.jor = { kind, with: b.id }; b.jor = { kind, with: a.id }; }
  }
  for (const id of m.cuts) { const c = g.pieces[id]; c.pos = YARD; c.jor = null; c.order = 0; c.lap = false; }

  const finished = m.to === G.fin;
  // Team play: a player whose pieces are all home hands their unused push-backs to the partner.
  if (finished && g.settings.mode === "team") {
    const s = seatOfColor(g, m.color), partner = g.seats[(s + 2) % 4];
    if (partner && allFinished(g, m.color) && g.seats[s].kajanoLeft > 0) {
      partner.kajanoLeft += g.seats[s].kajanoLeft;
      g.seats[s].kajanoLeft = 0;
    }
  }
  g.event = { type: "moved", seat, kind: m.kind, cuts: m.cuts.length, finished };

  // single play: a player with every piece home takes the next place; the rest play on
  if (g.settings.mode === "single") {
    const s = seatOfColor(g, m.color);
    g.places ??= [];
    if (allFinished(g, m.color) && !g.places.includes(s)) {
      g.places.push(s);
      g.event = { type: "placed", seat: s, place: g.places.length };
      if (singleLeft(g) <= 1) return endSingle(g);
      g.moves = [];
      nextTurn(g);
      return g;
    }
  }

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
  use(g);
  if (g.phase === "over" || g.seats[seat].removed) return g;
  g.seats[seat].removed = true;
  g.event = { type: "removed", seat };
  if (g.settings.mode === "single" && (g.places ?? []).length > 0) {
    if (singleLeft(g) <= 1) return endSingle(g);
    if (g.turn === seat) nextTurn(g);
    return g;
  }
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

/** Single play: players still racing (not home, not gone). */
const singleLeft = (g: GameState) => g.seats.filter((x, i) => !x.removed && !(g.places ?? []).includes(i)).length;
/** Single play over: the last one racing takes the last place. */
function endSingle(g: GameState): GameState {
  const places = g.places ?? [];
  const rest = g.seats.map((_, i) => i).filter((i) => !g.seats[i].removed && !places.includes(i));
  g.places = [...places, ...rest];
  g.winners = g.places.slice(0, 1);
  g.phase = "over";
  g.moves = [];
  return g;
}

/** Simple choice used for bots and for a player whose time ran out. */
export function autoMove(g: GameState): Move | null {
  use(g);
  let best: Move | null = null;
  let bestScore = -Infinity;
  for (const m of g.moves) {
    const score = m.cuts.length * 100 + (m.to === G.fin ? 60 : 0) + (m.kind === "out" ? 40 : 0) + (m.kind === "kajano" ? -80 : 0) + (m.kind === "skip" ? -40 : 0) + m.to + Math.random();
    if (score > bestScore) { bestScore = score; best = m; }
  }
  return best;
}

// ---------- coins ----------
export const ENTRY_FEES = [0, 10, 20, 50, 100] as const;
export type EntryFee = (typeof ENTRY_FEES)[number];
/** Creating a private room costs this many coins; playing again in it costs REMATCH_FEE. */
export const ROOM_FEE = 10;
export const REMATCH_FEE = 3;
/** Board fee: 10% of the pot (10 coins -> 1 coin). */
export const HOUSE_CUT = 0.1;

/** Prize amounts, best place first. Team: two winners share it. Single: 1st 70%, 2nd 30% (two players: winner takes all). */
export function prizeSplit(fee: number, players: number, mode: GameMode): number[] {
  const pot = fee * players;
  const prize = pot - Math.floor(pot * HOUSE_CUT);
  if (prize <= 0) return [];
  if (mode === "team") { const half = Math.floor(prize / 2); return [half, half]; }
  if (players <= 2) return [prize];
  const first = Math.round(prize * 0.7);
  return [first, prize - first];
}

/** Seats in finishing order: winners first, then whoever is closest to finishing. Removed players last. */
export function ranking(g: GameState): number[] {
  use(g);
  const score = (seat: number) => {
    const own = g.pieces.filter((p) => p.color === g.seats[seat].color);
    return own.filter((p) => p.pos === G.fin).length * 1000 + own.reduce((n, p) => n + (p.pos < 0 ? 0 : p.pos + 1), 0);
  };
  const first = g.places?.length ? g.places : g.winners;
  const rest = g.seats.map((_, i) => i).filter((i) => !first.includes(i))
    .sort((a, b) => Number(g.seats[a].removed) - Number(g.seats[b].removed) || score(b) - score(a));
  return [...first, ...rest];
}

/** Who gets what at the end of a coin match (seat -> coins). Removed players get nothing. */
export function payouts(g: GameState, fee: number): Map<number, number> {
  const out = new Map<number, number>();
  const split = prizeSplit(fee, g.seats.length, g.settings.mode);
  if (!split.length) return out;
  const prize = split.reduce((a, b) => a + b, 0);
  if (g.settings.mode === "team") {
    const w = g.winners.filter((i) => !g.seats[i].removed);
    w.forEach((i) => out.set(i, Math.floor(prize / w.length)));
    return out;
  }
  const order = ranking(g).filter((i) => !g.seats[i].removed);
  if (order.length === 1) { out.set(order[0], prize); return out; }
  split.forEach((amount, place) => { if (order[place] !== undefined) out.set(order[place], amount); });
  return out;
}
