// The six-player Ludo board: six arms of 3 x 6 squares around a small hexagon centre,
// one per colour, with each colour's yard in the gap clockwise after its arm.
// Coordinates are centred on (0, 0); one square = 1 unit.
import { absFor, G6, type GameState, type Piece } from "@game/shared";

const R0 = 2.6; // where the arms begin (the centre hexagon's size)
const STEP = 60;
/** Direction of arm a, in degrees (90 = straight down), before turning the board for the viewer. */
const armDeg = (a: number) => 90 + STEP * a;
const rad = (d: number) => (d * Math.PI) / 180;

/** Centre of a square in arm `a`: column v (-1 left, 0 middle, +1 right), u squares out from the centre. */
function cellXY(a: number, v: number, u: number, turn: number): [number, number] {
  const f = rad(armDeg(a) + turn), r = R0 + u + 0.5;
  return [Math.cos(f) * r - Math.sin(f) * v, Math.sin(f) * r + Math.cos(f) * v];
}

type Cell = { a: number; v: number; u: number };
// The 78 track squares in playing order. Square 13·c is colour c's start (its arm's right
// column, one in from the tip); 13·c − 2 is the tip where colour c turns into its home column.
const TRACK6: Cell[] = (() => {
  const out: Cell[] = [];
  const right = (a: number, from: number) => { for (let u = from; u >= 0; u--) out.push({ a, v: 1, u }); };
  right(0, 4);
  for (let k = 1; k <= 6; k++) {
    const a = k % 6;
    for (let u = 0; u <= 5; u++) out.push({ a, v: -1, u });
    out.push({ a, v: 0, u: 5 });
    out.push({ a, v: 1, u: 5 });
    if (k < 6) right(a, 4);
  }
  return out;
})();

/** Where to draw a piece (already turned for the viewer). */
export function spot6(g: GameState, p: Piece, indexInColor: number, turn: number): [number, number] {
  const c = p.color;
  if (p.pos < 0) {
    const f = rad(armDeg(c) + STEP / 2 + turn), r = R0 + 4.1;
    const cx = Math.cos(f) * r, cy = Math.sin(f) * r;
    const dx = indexInColor % 2 ? 0.55 : -0.55, dy = indexInColor < 2 ? -0.55 : 0.55;
    return [cx + dx, cy + dy];
  }
  if (p.pos === G6.fin) { const f = rad(armDeg(c) + turn); return [Math.cos(f) * 1.45, Math.sin(f) * 1.45]; }
  if (p.pos >= G6.home) return cellXY(c, 0, 4 - (p.pos - G6.home), turn);
  const cell = TRACK6[absFor(g, c, p.pos)];
  return cellXY(cell.a, cell.v, cell.u, turn);
}

/** The board itself (squares, yards, centre). Turned by `turn` degrees. */
export function Board6Art({ used, colors, turn }: { used: Set<number>; colors: string[]; turn: number }) {
  const square = (key: string, a: number, v: number, u: number, fill: string, star = false) => {
    const [x, y] = cellXY(a, v, u, turn);
    return (
      <g key={key} transform={`translate(${x},${y}) rotate(${armDeg(a) + turn})`}>
        <rect x={-0.45} y={-0.45} width={0.9} height={0.9} rx={0.13} fill={fill} stroke="#d8cdb9" strokeWidth={0.02} />
        {star && <path d="M0,-0.3 L0.07,-0.1 L0.28,-0.09 L0.11,0.04 L0.18,0.25 L0,0.13 L-0.18,0.25 L-0.11,0.04 L-0.28,-0.09 L-0.07,-0.1 Z" fill="#c3b59c" transform={`rotate(${-(armDeg(a) + turn)})`} />}
      </g>
    );
  };
  return (
    <g>
      {/* yards */}
      {colors.map((col, c) => {
        const f = rad(armDeg(c) + STEP / 2 + turn), r = R0 + 4.1;
        const x = Math.cos(f) * r, y = Math.sin(f) * r;
        return (
          <g key={`y${c}`} opacity={used.has(c) ? 1 : 0.35}>
            <circle cx={x} cy={y} r={1.5} fill={`url(#yard${c})`} stroke="#fff" strokeWidth={0.08} />
            {[[-0.55, -0.55], [0.55, -0.55], [-0.55, 0.55], [0.55, 0.55]].map(([dx, dy], i) => (
              <circle key={i} cx={x + dx} cy={y + dy + 0.08} r={0.42} fill="url(#nest)" />
            ))}
          </g>
        );
      })}
      {/* track */}
      {TRACK6.map((cell, i) => {
        const startOf = G6.start.indexOf(i);
        return square(`t${i}`, cell.a, cell.v, cell.u, startOf >= 0 ? `url(#lane${startOf})` : "url(#cell)", G6.safe.has(i) && startOf < 0);
      })}
      {/* home columns */}
      {colors.map((_, c) => [0, 1, 2, 3, 4].map((u) => square(`h${c}-${u}`, c, 0, u, `url(#lane${c})`)))}
      {/* centre */}
      {colors.map((_, c) => {
        const a1 = rad(armDeg(c) - 30 + turn), a2 = rad(armDeg(c) + 30 + turn), r = R0 / Math.cos(rad(30));
        return <polygon key={`c${c}`} points={`0,0 ${Math.cos(a1) * r},${Math.sin(a1) * r} ${Math.cos(a2) * r},${Math.sin(a2) * r}`} fill={`url(#yard${c})`} stroke="#fffaf0" strokeWidth={0.06} />;
      })}
      <circle r={0.5} fill="#fffaf0" stroke="#e6c35c" strokeWidth={0.08} />
    </g>
  );
}
export const VIEW6 = "-9.4 -9.4 18.8 18.8";
