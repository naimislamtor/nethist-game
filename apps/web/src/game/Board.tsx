// The Ludo board (SVG, 15 x 15 grid units) with glossy tokens that hop
// square by square when they move.
import { useEffect, useRef, useState, type PointerEvent } from "react";
import { sfx } from "./sfx";
import { Board6Art, spot6, VIEW6 } from "./board6";
import { absSquare, FINISH, geometryOf, HOME_FIRST, START, type GameState, type Piece } from "@game/shared";

// red, green, yellow, blue, then purple and orange for the six-player board
export const COLORS = ["#ff4d5e", "#22c55e", "#facc15", "#3b82f6", "#a855f7", "#fb923c"];
export const DARK = ["#b4142a", "#137a3a", "#b98a00", "#1d4ed8", "#6b21a8", "#c2410c"];
export const LIGHT = ["#ffb3bb", "#a7f3c4", "#fff1a8", "#bcd6ff", "#e9d5ff", "#fed7aa"];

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
const FINISH_SPOT: [number, number][] = [[6.55, 7.5], [7.5, 6.55], [8.45, 7.5], [7.5, 8.45]];
// square where each color turns into its home column, and the arrow direction (degrees)
const ENTRY: { abs: number; rot: number }[] = [{ abs: 50, rot: 0 }, { abs: 11, rot: 90 }, { abs: 24, rot: 180 }, { abs: 37, rot: 270 }];

function yardSpots(color: number, n: number): [number, number][] {
  const [x0, y0] = YARD_ORIGIN[color];
  const xs = n === 4 ? [2.15, 3.85] : [1.75, 3, 4.25];
  const ys = [2.15, 3.85];
  const out: [number, number][] = [];
  for (const y of ys) for (const x of xs) out.push([x0 + x, y0 + y]);
  return out;
}

function spot(p: Piece, indexInColor: number, perColor: number): [number, number] {
  if (p.pos < 0) return yardSpots(p.color, perColor)[indexInColor];
  if (p.pos === FINISH) return FINISH_SPOT[p.color];
  if (p.pos >= HOME_FIRST) { const [x, y] = HOME_COL[p.color][p.pos - HOME_FIRST]; return [x + 0.5, y + 0.5]; }
  const [x, y] = TRACK[absSquare(p.color, p.pos)];
  return [x + 0.5, y + 0.5];
}

const STAR = "M0,-0.34 L0.08,-0.11 L0.32,-0.1 L0.13,0.05 L0.2,0.28 L0,0.15 L-0.2,0.28 L-0.13,0.05 L-0.32,-0.1 L-0.08,-0.11 Z";

/** Gradients used by tokens and the board. Put once inside each <svg>. */
export function TokenDefs() {
  return (
    <defs>
      {COLORS.map((c, i) => (
        <radialGradient key={i} id={`tok${i}`} cx="0.35" cy="0.3" r="0.8">
          <stop offset="0" stopColor="#fff" stopOpacity="0.95" />
          <stop offset="0.18" stopColor={LIGHT[i]} />
          <stop offset="0.55" stopColor={c} />
          <stop offset="1" stopColor={DARK[i]} />
        </radialGradient>
      ))}
      {COLORS.map((c, i) => (
        <linearGradient key={i} id={`yard${i}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={LIGHT[i]} />
          <stop offset="0.35" stopColor={c} />
          <stop offset="1" stopColor={DARK[i]} />
        </linearGradient>
      ))}
      {COLORS.map((c, i) => (
        <linearGradient key={i} id={`lane${i}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={c} />
          <stop offset="1" stopColor={DARK[i]} />
        </linearGradient>
      ))}
      <linearGradient id="cell" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#ffffff" />
        <stop offset="1" stopColor="#ece4d6" />
      </linearGradient>
      <linearGradient id="frame" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stopColor="#6b4bd6" />
        <stop offset="1" stopColor="#2a1a6e" />
      </linearGradient>
      <radialGradient id="nest" cx="0.5" cy="0.4" r="0.6">
        <stop offset="0" stopColor="#ffffff" />
        <stop offset="1" stopColor="#e3dccf" />
      </radialGradient>
    </defs>
  );
}

/** A glossy pawn standing at (0,0). */
export function Token({ color, scale = 1 }: { color: number; scale?: number }) {
  return (
    <g transform={`scale(${scale})`}>
      <ellipse cx={0} cy={0.3} rx={0.27} ry={0.09} fill="#000" opacity={0.35} />
      <ellipse cx={0} cy={0.2} rx={0.26} ry={0.11} fill={DARK[color]} />
      <path d="M-0.21,0.2 Q-0.17,-0.02 -0.07,-0.1 L0.07,-0.1 Q0.17,-0.02 0.21,0.2 Z" fill={`url(#tok${color})`} stroke={DARK[color]} strokeWidth={0.02} />
      <circle cx={0} cy={-0.2} r={0.16} fill={`url(#tok${color})`} stroke={DARK[color]} strokeWidth={0.02} />
      <ellipse cx={-0.05} cy={-0.26} rx={0.055} ry={0.035} fill="#fff" opacity={0.85} />
    </g>
  );
}

/** Shows the last move square by square along its path; cut pieces jump home after it arrives. */
function useAnimatedPositions(game: GameState) {
  const [shown, setShown] = useState(() => new Map(game.pieces.map((p) => [p.id, p.pos])));
  const [anim, setAnim] = useState<{ key: number; pieces: number[]; path: number[]; i: number } | null>(null);
  // after a capture: a laughing face over the capturing piece, a crying face over each piece sent home
  const [faces, setFaces] = useState<{ key: number; laugh: number[]; cry: number[] } | null>(null);
  useEffect(() => { if (!faces) return; const t = setTimeout(() => setFaces(null), 2400); return () => clearTimeout(t); }, [faces]);

  // a new move arrived: start walking its path
  useEffect(() => {
    const lp = game.lastPath;
    const moving = lp && lp.pieces.some((id) => shown.get(id) !== game.pieces[id].pos);
    if (lp && moving) setAnim({ key: game.counter, pieces: lp.pieces, path: lp.path, i: 0 });
    else setShown(new Map(game.pieces.map((p) => [p.id, p.pos])));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game.counter, game.rolls]);

  useEffect(() => {
    if (!anim) return;
    if (anim.i >= anim.path.length) {
      // done: now let everything else (cut pieces) settle
      const ev = game.event;
      if (ev?.type === "moved" && ev.cuts) {
        sfx.capture();
        const cut = game.pieces.filter((p) => p.pos < 0 && shown.get(p.id) !== undefined && shown.get(p.id)! >= 0).map((p) => p.id);
        setFaces({ key: game.counter, laugh: anim.pieces.slice(0, 1), cry: cut });
        setTimeout(() => sfx.cry(), 350);
      } else if ((ev?.type === "moved" && ev.finished) || ev?.type === "placed") sfx.home();
      const t = setTimeout(() => { setShown(new Map(game.pieces.map((p) => [p.id, p.pos]))); setAnim(null); }, 120);
      return () => clearTimeout(t);
    }
    const t = setTimeout(() => {
      sfx.step();
      setShown((prev) => { const next = new Map(prev); for (const id of anim.pieces) next.set(id, anim.path[anim.i]); return next; });
      setAnim({ ...anim, i: anim.i + 1 });
    }, anim.i === 0 ? 0 : 170);
    return () => clearTimeout(t);
  }, [anim, game]);

  return { shown, faces };
}

type Props = {
  game: GameState;
  movable: Set<number>;
  selected: number | null;
  onPiece: (id: number) => void;
  /** Quarter turns clockwise, so the viewer's own corner can sit bottom-left. */
  rotation?: number;
  /** Six-player board: the viewer's colour (its arm is turned to point down). */
  myColor?: number;
};

export function Board({ game, movable, selected, onPiece, rotation = 0, myColor = 0 }: Props) {
  const six = game.settings.seats === 6;
  const stars = geometryOf(game).safe; // family rules: only the start squares
  const turn = ((rotation % 4) + 4) % 4;
  const turn6 = -60 * myColor;
  const rot = (x: number, y: number): [number, number] => {
    for (let i = 0; i < turn; i++) [x, y] = [15 - y, x];
    return [x, y];
  };
  const usedColors = new Set(game.seats.map((s) => s.color));
  const { shown, faces } = useAnimatedPositions(game);
  const perColor = game.settings.pieces;

  const pieces = game.pieces.map((p) => ({ ...p, pos: shown.get(p.id) ?? p.pos }));
  const indexInColor = new Map<number, number>();
  for (const p of pieces) indexInColor.set(p.id, pieces.filter((q) => q.color === p.color && q.id < p.id).length);

  const groups = new Map<string, typeof pieces>();
  for (const p of pieces) {
    if (p.pos < 0) continue;
    const key = (six ? spot6(game, p, indexInColor.get(p.id)!, turn6) : rot(...spot(p, indexInColor.get(p.id)!, perColor))).join(",");
    groups.set(key, [...(groups.get(key) ?? []), p]);
  }
  const place = (p: Piece): { x: number; y: number; s: number } => {
    const [x, y] = (six ? spot6(game, p, indexInColor.get(p.id)!, turn6) : rot(...spot(p, indexInColor.get(p.id)!, perColor)));
    if (p.pos < 0) return { x, y, s: six ? 1.05 : 1.4 };
    const group = (groups.get([x, y].join(",")) ?? []).slice().sort((a, b) => a.order - b.order || a.id - b.id);
    const fin = p.pos === (six ? 83 : FINISH);
    if (group.length < 2) return { x, y, s: fin ? 0.75 : six ? 1.05 : 1.25 };
    const k = group.findIndex((q) => q.id === p.id);
    const n = Math.min(group.length, 6);
    const r = fin ? 0.28 : 0.17;
    const a = (k / n) * Math.PI * 2 - Math.PI * 0.75;
    return { x: x + Math.cos(a) * r, y: y + Math.sin(a) * r, s: fin ? 0.6 : 0.95 };
  };
  const drawOrder = pieces.slice().sort((a, b) => place(a).y - place(b).y || a.order - b.order);

  // One tap anywhere near a movable piece picks it: phones miss small pawns, and other pawns
  // standing on top used to swallow the tap. The nearest movable piece within about a square wins.
  const svgRef = useRef<SVGSVGElement>(null);
  // Only a real, short tap moves a piece: not a swipe, not a press that began before the
  // pieces could move (like the dice throw), and not a touch at the very moment they light up.
  const ready = useRef(0);
  const down = useRef<{ x: number; y: number; at: number } | null>(null);
  const movableKey = [...movable].join(",");
  useEffect(() => { ready.current = movable.size ? Date.now() : 0; }, [movableKey]);
  const press = (e: PointerEvent<SVGSVGElement>) => { down.current = { x: e.clientX, y: e.clientY, at: Date.now() }; };
  const tap = (e: PointerEvent<SVGSVGElement>) => {
    const d0 = down.current;
    down.current = null;
    if (!movable.size || !svgRef.current || !d0) return;
    if (d0.at < ready.current + 250 || Date.now() - d0.at > 700 || Math.hypot(e.clientX - d0.x, e.clientY - d0.y) > 16) return;
    const m = svgRef.current.getScreenCTM();
    if (!m) return;
    const pt = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    let best: { id: number; d: number } | null = null;
    for (const p of pieces) {
      if (!movable.has(p.id)) continue;
      const { x, y } = place(p);
      const d = Math.hypot(pt.x - x, pt.y - y);
      if (d < 0.8 && (!best || d < best.d)) best = { id: p.id, d };
    }
    if (best) onPiece(best.id);
  };

  return (
    <svg ref={svgRef} viewBox={six ? VIEW6 : "-0.45 -0.45 15.9 15.9"} className="board" role="img" aria-label="Ludo board" onPointerDown={press} onPointerUp={tap} onPointerCancel={() => { down.current = null; }}>
      <TokenDefs />
      {six ? (
        <>
          <circle r={9.3} fill="url(#frame)" />
          <circle r={9.0} fill="#fbf6ec" />
          <Board6Art used={usedColors} colors={COLORS} turn={turn6} />
        </>
      ) : <>
      <rect x={-0.45} y={-0.45} width={15.9} height={15.9} rx={0.7} fill="url(#frame)" />
      <rect x={-0.15} y={-0.15} width={15.3} height={15.3} rx={0.45} fill="#fbf6ec" />
      <g transform={`rotate(${turn * 90} 7.5 7.5)`}>

      {/* yards */}
      {YARD_ORIGIN.map(([x, y], c) => (
        <g key={c} opacity={usedColors.has(c) ? 1 : 0.3}>
          <rect x={x + 0.08} y={y + 0.08} width={5.84} height={5.84} rx={0.55} fill={`url(#yard${c})`} />
          <rect x={x + 0.75} y={y + 0.75} width={4.5} height={4.5} rx={0.45} fill="#fffaf0" stroke={DARK[c]} strokeWidth={0.06} />
          {yardSpots(c, perColor).map(([sx, sy], i) => (
            <g key={i}>
              <circle cx={sx} cy={sy + 0.12} r={0.5} fill="url(#nest)" stroke={LIGHT[c]} strokeWidth={0.08} />
            </g>
          ))}
        </g>
      ))}

      {/* track */}
      {TRACK.map(([x, y], i) => {
        const startColor = START.indexOf(i);
        const isStart = startColor >= 0;
        return (
          <g key={i}>
            <rect x={x + 0.05} y={y + 0.05} width={0.9} height={0.9} rx={0.14}
              fill={isStart ? `url(#lane${startColor})` : "url(#cell)"} stroke="#d8cdb9" strokeWidth={0.02} />
            {stars.has(i) && (
              <path d={STAR} transform={`translate(${x + 0.5},${y + 0.5})`} fill={isStart ? "#fff" : "#c3b59c"} opacity={isStart ? 0.95 : 1} />
            )}
          </g>
        );
      })}
      {ENTRY.map(({ abs, rot }, c) => {
        const [x, y] = TRACK[abs];
        return (
          <path key={c} d="M-0.22,-0.16 L0.12,0 L-0.22,0.16 Z" transform={`translate(${x + 0.5},${y + 0.5}) rotate(${rot})`} fill={COLORS[c]} />
        );
      })}
      {HOME_COL.map((cells, c) => cells.map(([x, y], i) => (
        <rect key={`${c}-${i}`} x={x + 0.05} y={y + 0.05} width={0.9} height={0.9} rx={0.14} fill={`url(#lane${c})`} />
      )))}

      {/* centre home */}
      <rect x={6} y={6} width={3} height={3} fill="#fffaf0" />
      <polygon points="6.05,6.05 6.05,8.95 7.5,7.5" fill={`url(#yard0)`} />
      <polygon points="6.05,6.05 8.95,6.05 7.5,7.5" fill={`url(#yard1)`} />
      <polygon points="8.95,6.05 8.95,8.95 7.5,7.5" fill={`url(#yard2)`} />
      <polygon points="6.05,8.95 8.95,8.95 7.5,7.5" fill={`url(#yard3)`} />
      <circle cx={7.5} cy={7.5} r={0.42} fill="#fffaf0" stroke="#e6c35c" strokeWidth={0.08} />
      <path d={STAR} transform="translate(7.5,7.52) scale(1.05)" fill="#f0b400" />
      </g>
      </>}

      {/* tokens */}
      {drawOrder.map((p) => {
        const { x, y, s } = place(p);
        const can = movable.has(p.id);
        const sel = selected === p.id;
        return (
          <g key={p.id} className="token" style={{ transform: `translate(${x}px, ${y}px)` }}
            cursor={can ? "pointer" : "default"}>
            {can && <circle r={0.52} className="glow" fill="none" stroke="#fff" strokeWidth={0.08} />}
            {sel && <circle r={0.52} fill="none" stroke="#111" strokeWidth={0.09} />}
            {p.jor && (
              <ellipse cy={0.2} rx={0.38} ry={0.17} fill="none" stroke={p.jor.kind === "stop" ? "#f0b400" : "#fff"} strokeWidth={0.07}
                strokeDasharray={p.jor.kind === "stop" ? undefined : "0.1 0.07"} />
            )}
            <g key={p.pos} className="hop">
              <g className={can ? "bounce" : undefined}>
                <Token color={p.color} scale={s} />
              </g>
            </g>
          </g>
        );
      })}
      {faces && [...faces.laugh.map((id) => ({ id, e: "😂" })), ...faces.cry.map((id) => ({ id, e: "😭" }))].map(({ id, e }) => {
        const { x, y } = place(pieces[id]);
        return <text key={`${faces.key}-${id}`} className="board-face" x={x} y={y - 0.55} textAnchor="middle" fontSize={1.1}>{e}</text>;
      })}
    </svg>
  );
}
