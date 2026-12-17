// Two of my pieces on one square + an even roll (family rules): tapping EITHER piece must offer
// both "one piece" and "the pair together", never move the pair by itself. Mirrors Room.tsx movesFor.
import { legalMoves, newGame, validSettings, type GameState } from "../packages/shared/src/ludo.ts";
let fails = 0;
const check = (n: string, c: boolean, x = "") => { if (!c) fails++; console.log(c ? "PASS" : "FAIL", n, x); };
const g: GameState = newGame(validSettings({ mode: "single", seats: 2, rules: "family", pieces: 6 }),
  [{ playerId: "a", name: "A", bot: false }, { playerId: "b", name: "B", bot: false }]);
const mine = g.pieces.filter((p) => p.color === g.seats[g.turn].color);
mine[0].pos = 5; mine[1].pos = 5;
g.dice = 4; g.phase = "move";
const moves = legalMoves(g);
const movesFor = (id: number) => {
  const p = g.pieces[id];
  const ids = new Set(g.pieces.filter((q) => q.color === p.color && q.pos === p.pos && p.pos >= 0).map((q) => q.id).concat(id));
  return moves.filter((m) => m.pieces.some((x) => ids.has(x)));
};
for (const p of [mine[0], mine[1]]) {
  const ms = movesFor(p.id);
  check(`tap piece ${p.id}: single and pair offered`, ms.some((m) => m.kind === "single") && ms.some((m) => m.kind === "jor"), ms.map((m) => m.kind).join(","));
}
process.exit(fails ? 1 : 0);
