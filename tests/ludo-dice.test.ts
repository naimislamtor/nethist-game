// The Ludo dice: every seat gets a six within 5 rolls, the same rule for all, still random.
import { SixWatch } from "../apps/server/src/dice.ts";
let fails = 0;
const check = (n: string, c: boolean, x = "") => { if (!c) fails++; console.log(c ? "PASS" : "FAIL", n, x); };
const w = new SixWatch(), game = {}, N = 60000;
const rate: number[] = [];
let worst = 0; const gaps = new Set<number>(); const faces = new Set<number>();
for (let seat = 0; seat < 6; seat++) {
  let since = 0, sixes = 0;
  for (let i = 0; i < N; i++) {
    const n = w.roll(game, seat); faces.add(n); since++;
    if (n === 6) { sixes++; worst = Math.max(worst, since); gaps.add(since); since = 0; }
  }
  rate.push(sixes / N);
}
check("a six at least once in every 5 rolls", worst === 5, `longest wait ${worst}`);
check("the wait varies (1 to 5)", gaps.size === 5);
check("only 1..6", faces.size === 6 && [...faces].every((n) => n >= 1 && n <= 6));
check("same chance for every seat", Math.max(...rate) - Math.min(...rate) < 0.02, rate.map((r) => r.toFixed(3)).join(" "));
// always rolling 1 otherwise: the count is per seat and per game
const low = new SixWatch((min) => min); // limit 4, dice 1
const a = {}, b = {};
low.roll(a, 0); low.roll(a, 0); low.roll(a, 0);
check("another seat has its own count", low.roll(a, 1) === 1);
check("another game has its own count", low.roll(b, 0) === 1);
check("the 4th roll is the six", low.roll(a, 0) === 6);
process.exit(fails ? 1 : 0);
