// Draws the Ludo board as SVG (15 x 15 grid) and the pieces on it.
import { absSquare, FINISH, LAST_TRACK, SAFE, START, type GameState, type Piece } from "@game/shared";

export const COLORS = ["#e5484d", "#30a46c", "#f5c518", "#3e8ef7"];
const DARK = ["#a8262b", "#1d6b46", "#b38e00", "#1f5fb8"];

// Main track: 52 squares, index 0 = red's start, going clockwise.
const TRACK: [number, number][] = [
  [1, 6], [2, 6], [3, 6], [4, 6], [5, 6],
  [6, 5], [6, 4], [6, 3], [6, 2], [6, 1], [6, 0],
  [7, 0],
  [8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5],
  [9, 6], [10, 6], [11, 6], [12, 6], [13, 6], [14, 6],
  [14, 7],
  [14, 8], [13, 8], [12, 8], [11, 8], [10, 8], [9, 8],
  [8, 9], [8, 10], [8, 11], [8, 12], [8, 13], [8, 14],
  [7, 14],
  [6, 14], [6, 13], [6, 12], [6, 11], [6, 10], [6, 9],
  [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8],
  [0, 7],
  [0, 6],
];
const HOME_COL: [number, number][][] = [
  [[1, 7], [2, 7], [3, 7], [4, 7], [5, 7]],
  [[7, 1], [7, 2], [7, 3], [7, 4], [7, 5]],
  [[13, 7], [12, 7], [11, 7], [10, 7], [9, 7]],
  [[7, 13], [7, 12], [7, 11], [7, 10], [7, 9]],
];
const YARD_ORIGIN: [number, number][] = [[0, 0], [9, 0], [9, 9], [0, 9]];
const FINISH_SPOT: [number, number][] = [[6.45, 7.5], [7.5, 6.45], [8.55, 7.5], [7.5, 8.55]];

/** Centre of the cell a piece stands on (in grid units). */
function spot(p: Piece, indexInColor: number, perColor: number): [number, number] {
  if (p.pos < 0) {
    const [x0, y0] = YARD_ORIGIN[p.color];
    if (perColor === 4) return [x0 + [2.1, 3.9][indexInColor % 2], y0 + [2.1, 3.9][Math.floor(indexInColor / 2) % 2]];
    return [x0 + [1.6, 3, 4.4][indexInColor % 3], y0 + [2.1, 3.9][Math.floor(indexInColor / 3) % 2]];
  }
  if (p.pos === FINISH) return FINISH_SPOT[p.color];
  if (p.pos > LAST_TRACK) { const [x, y] = HOME_COL[p.color][p.pos - LAST_TRACK - 1]; return [x + 0.5, y + 0.5]; }
  const [x, y] = TRACK[absSquare(p.color, p.pos)];
  return [x + 0.5, y + 0.5];
}

type Props = {
  game: GameState;
  movable: Set<number>;
  selected: number | null;
  onPiece: (id: number) => void;
};

export function Board({ game, movable, selected, onPiece }: Props) {
  const usedColors = new Set(game.seats.map((s) => s.color));

  // where each piece goes, with small offsets when several share a square
  const placed = new Map<string, Piece[]>();
  const indexInColor = new Map<number, number>();
  for (const p of game.pieces) {
    const i = game.pieces.filter((q) => q.color === p.color && q.id < p.id).length;
    indexInColor.set(p.id, i);
    if (p.pos < 0) continue;
    const key = spot(p, i, game.settings.pieces).join(",");
    placed.set(key, [...(placed.get(key) ?? []), p]);
  }
  const offset = (p: Piece): [number, number] => {
    const [x, y] = spot(p, indexInColor.get(p.id)!, game.settings.pieces);
    if (p.pos < 0) return [x, y];
    const group = (placed.get([x, y].join(",")) ?? []).slice().sort((a, b) => a.order - b.order);
    if (group.length < 2) return [x, y];
    const k = group.indexOf(p);
    const n = Math.min(group.length, 6);
    const r = p.pos === FINISH ? 0.3 : 0.2;
    const angle = (k / n) * Math.PI * 2 - Math.PI / 2;
    return [x + Math.cos(angle) * r, y + Math.sin(angle) * r];
  };
  // draw lower pieces first so the top one (last arrived) is on top
  const drawOrder = game.pieces.slice().sort((a, b) => a.order - b.order);

  return (
    <svg viewBox="0 0 15 15" className="board" role="img" aria-label="Ludo board">
      <rect x={0} y={0} width={15} height={15} fill="#f6f1e7" />
      {/* yards */}
      {YARD_ORIGIN.map(([x, y], c) => (
        <g key={c} opacity={usedColors.has(c) ? 1 : 0.35}>
          <rect x={x} y={y} width={6} height={6} fill={COLORS[c]} />
          <rect x={x + 0.7} y={y + 0.7} width={4.6} height={4.6} rx={0.4} fill="#fffdf8" />
        </g>
      ))}
      {/* track squares */}
      {TRACK.map(([x, y], i) => {
        const startColor = START.indexOf(i);
        return (
          <g key={i}>
            <rect x={x} y={y} width={1} height={1} fill={startColor >= 0 ? COLORS[startColor] : "#fffdf8"} stroke="#c9bfae" strokeWidth={0.03} />
            {SAFE.has(i) && <text x={x + 0.5} y={y + 0.72} fontSize={0.62} textAnchor="middle" fill={startColor >= 0 ? "#fff" : "#9a8f7c"}>★</text>}
          </g>
        );
      })}
      {HOME_COL.map((cells, c) => cells.map(([x, y], i) => (
        <rect key={`${c}-${i}`} x={x} y={y} width={1} height={1} fill={COLORS[c]} stroke="#c9bfae" strokeWidth={0.03} />
      )))}
      {/* centre */}
      <polygon points="6,6 6,9 7.5,7.5" fill={COLORS[0]} />
      <polygon points="6,6 9,6 7.5,7.5" fill={COLORS[1]} />
      <polygon points="9,6 9,9 7.5,7.5" fill={COLORS[2]} />
      <polygon points="6,9 9,9 7.5,7.5" fill={COLORS[3]} />

      {/* pieces */}
      {drawOrder.map((p) => {
        const [x, y] = offset(p);
        const can = movable.has(p.id);
        const sel = selected === p.id;
        return (
          <g key={p.id} onClick={() => can && onPiece(p.id)} style={{ cursor: can ? "pointer" : "default" }}>
            {can && <circle cx={x} cy={y} r={0.46} fill="none" stroke="#111" strokeWidth={0.07} strokeDasharray="0.15 0.1" className="pulse" />}
            {p.jor && (
              <circle cx={x} cy={y} r={0.4} fill="none" stroke={p.jor.kind === "stop" ? "#111" : "#555"} strokeWidth={0.08}
                strokeDasharray={p.jor.kind === "stop" ? undefined : "0.12 0.08"} />
            )}
            <circle cx={x} cy={y} r={0.3} fill={COLORS[p.color]} stroke={sel ? "#000" : DARK[p.color]} strokeWidth={sel ? 0.1 : 0.06} />
            <circle cx={x - 0.08} cy={y - 0.09} r={0.09} fill="#fff" opacity={0.55} />
          </g>
        );
      })}
    </svg>
  );
}
