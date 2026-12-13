// Rules check for the ষোলো গুটি engine (run with: npx tsx tests/sholo-engine.test.ts)
import { SHOLO_POINTS, SHOLO_LINES, captures, sholoMoves, sholoStart, type SholoBoard } from "../packages/shared/src/sholo";
let fails = 0; const check = (n: string, c: boolean, x: unknown = "") => { if (!c) fails++; console.log(c ? "PASS" : "FAIL", n, x); };
const at = (x: number, y: number) => SHOLO_POINTS.findIndex((p) => p.x === x && p.y === y);
check("37 points", SHOLO_POINTS.length === 37);
check("16 each at start", sholoStart().filter((s) => s === "a").length === 16 && sholoStart().filter((s) => s === "b").length === 16);
const deg = (i: number) => new Set(SHOLO_LINES.flatMap((l) => l.flatMap((p, k) => (p === i ? [l[k - 1], l[k + 1]] : [])).filter((n) => n !== undefined))).size;
check("centre has 8 neighbours", deg(at(2, 4)) === 8, deg(at(2, 4)));
check("odd point has 4", deg(at(1, 4)) === 4, deg(at(1, 4)));
check("triangle tip (2,2) has 8", deg(at(2, 2)) === 8, deg(at(2, 2)));
check("triangle corner (0,0) has 2", deg(at(0, 0)) === 2, deg(at(0, 0)));
check("triangle middle (2,1) has 4", deg(at(2, 1)) === 4, deg(at(2, 1)));
check("first player has moves only into middle row", sholoMoves(sholoStart(), "a").every((m) => SHOLO_POINTS[m.to].y === 4 && m.capture === null));
// multi-jump: a at (0,6) jumps b at (1,5) to (2,4), then b at (3,3) to (4,2)
const b: SholoBoard = Array(37).fill(null);
b[at(0, 6)] = "a"; b[at(1, 5)] = "b"; b[at(3, 3)] = "b";
const j1 = captures(b, at(0, 6));
check("diagonal jump", j1.length === 1 && j1[0].to === at(2, 4) && j1[0].capture === at(1, 5));
b[at(2, 4)] = "a"; b[at(0, 6)] = null; b[at(1, 5)] = null;
check("second jump available", captures(b, at(2, 4)).some((m) => m.to === at(4, 2)));
check("no diagonal from odd point", captures(Object.assign(Array(37).fill(null), { [at(1, 4)]: "a", [at(2, 3)]: "b" }), at(1, 4)).length === 0);
// jump into triangle: a at (2,3) over b at (2,2) to (2,1)
const t: SholoBoard = Array(37).fill(null); t[at(2, 3)] = "a"; t[at(2, 2)] = "b";
check("jump into triangle", captures(t, at(2, 3)).some((m) => m.to === at(2, 1)));
process.exit(fails ? 1 : 0);
