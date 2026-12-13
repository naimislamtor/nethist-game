// ষোলো গুটি (Sholo Guti): the Bangladeshi board game for two players.
// The board is a 5x5 grid with diagonals and a triangle on the top and bottom:
// 37 points. Each player has 16 pieces; only the middle row starts empty.
// A piece moves one step along a line to an empty point, or jumps over an
// enemy piece right next to it (on the same straight line) to the empty point
// behind it, capturing it. After a capture the same piece may keep jumping.
// You win when the other side has no pieces left or cannot move.

export type SholoSide = "a" | "b"; // a = bottom side at the start, moves first
export type SholoPoint = { x: number; y: number };

/** 10 minutes each, +5 seconds after every turn. */
export const SHOLO_CLOCK = { baseMs: 10 * 60_000, incrementMs: 5_000 } as const;
/** Turns (both players) in a row without a capture before the game is a draw. */
export const SHOLO_QUIET_LIMIT = 60;

// --- geometry: points at (x 0..4, y 0..8) ---
const P: SholoPoint[] = [];
const idx = new Map<string, number>();
const add = (x: number, y: number) => { idx.set(`${x},${y}`, P.length); P.push({ x, y }); };
for (const x of [0, 2, 4]) add(x, 0);
for (const x of [1, 2, 3]) add(x, 1);
for (let y = 2; y <= 6; y++) for (let x = 0; x <= 4; x++) add(x, y);
for (const x of [1, 2, 3]) add(x, 7);
for (const x of [0, 2, 4]) add(x, 8);
export const SHOLO_POINTS: readonly SholoPoint[] = P;
const at = (x: number, y: number) => idx.get(`${x},${y}`)!;

/** Every straight line on the board, as points in order. */
const LINES: number[][] = [];
const line = (pts: [number, number][]) => LINES.push(pts.map(([x, y]) => at(x, y)));
for (let y = 2; y <= 6; y++) line([0, 1, 2, 3, 4].map((x) => [x, y]));
for (const x of [0, 1, 3, 4]) line([2, 3, 4, 5, 6].map((y) => [x, y]));
line([0, 1, 2, 3, 4, 5, 6, 7, 8].map((y) => [2, y])); // centre line through both triangles
line([[0, 2], [1, 3], [2, 4], [3, 5], [4, 6]]);
line([[4, 2], [3, 3], [2, 4], [1, 5], [0, 6]]);
line([[0, 4], [1, 3], [2, 2], [3, 1], [4, 0]]); // into the top triangle
line([[4, 4], [3, 3], [2, 2], [1, 1], [0, 0]]);
line([[0, 4], [1, 5], [2, 6], [3, 7], [4, 8]]); // into the bottom triangle
line([[4, 4], [3, 5], [2, 6], [1, 7], [0, 8]]);
line([[1, 1], [2, 1], [3, 1]]);
line([[0, 0], [2, 0], [4, 0]]);
line([[1, 7], [2, 7], [3, 7]]);
line([[0, 8], [2, 8], [4, 8]]);
export const SHOLO_LINES: readonly number[][] = LINES;

/** neighbours: [to]; jumps: [over, to] */
const STEPS: number[][] = P.map(() => []);
const JUMPS: [number, number][][] = P.map(() => []);
for (const l of LINES) {
  for (let i = 0; i < l.length; i++) {
    for (const d of [1, -1]) {
      const n = l[i + d], j = l[i + 2 * d];
      if (n !== undefined && !STEPS[l[i]].includes(n)) STEPS[l[i]].push(n);
      if (n !== undefined && j !== undefined) JUMPS[l[i]].push([n, j]);
    }
  }
}

export type SholoBoard = (SholoSide | null)[];

export function sholoStart(): SholoBoard {
  return P.map((p) => (p.y < 4 ? "b" : p.y > 4 ? "a" : null));
}

export type SholoMove = { from: number; to: number; capture: number | null };

/** Jumps this piece can make now. */
export function captures(board: SholoBoard, from: number): SholoMove[] {
  const me = board[from];
  if (!me) return [];
  return JUMPS[from].filter(([o, t]) => board[o] && board[o] !== me && !board[t]).map(([o, t]) => ({ from, to: t, capture: o }));
}

/** All moves for a side; when `only` is set (in the middle of a multi-jump) just that piece's jumps. */
export function sholoMoves(board: SholoBoard, side: SholoSide, only: number | null = null): SholoMove[] {
  if (only !== null) return captures(board, only);
  const out: SholoMove[] = [];
  board.forEach((s, from) => {
    if (s !== side) return;
    for (const to of STEPS[from]) if (!board[to]) out.push({ from, to, capture: null });
    out.push(...captures(board, from));
  });
  return out;
}

export const sholoCount = (board: SholoBoard, side: SholoSide) => board.filter((s) => s === side).length;

export type SholoResultReason = "captured" | "blocked" | "resign" | "timeout" | "agreement" | "quiet" | "left";

export type SholoView = {
  code: string;
  hostId: string;
  visibility: "public" | "private";
  /** [a (bottom, moves first), b] */
  players: ({ id: string; name: string; connected: boolean } | null)[];
  status: "waiting" | "playing" | "over";
  /** 37 characters: "a", "b" or "." */
  board: string;
  turn: SholoSide;
  /** the piece that is in the middle of a chain of jumps */
  chain: number | null;
  lastMove: { from: number; to: number; capture: number | null } | null;
  /** turns in a row without a capture */
  quiet: number;
  clock: { a: number; b: number; running: SholoSide | null; elapsed: number };
  /** only for the player whose turn it is */
  legal: Record<number, number[]>;
  drawOffer: SholoSide | null;
  result: { winner: SholoSide | null; reason: SholoResultReason } | null;
  rematch: string[];
  chat: { from: string; name: string; text: string; at: number }[];
  game: number;
};

export type PublicSholo = { code: string; host: string };
