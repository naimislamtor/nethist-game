// Six-player Ludo (single, standard): a 78-square board. Random full games must finish with
// every place filled, and the 4-player board must stay as it was.
import { applyMove, applyRoll, autoMove, legalMoves, newGame, validSettings, absFor, geometryOf, G4, G6, FINISH, type GameState } from "../packages/shared/src/ludo.ts";
let fails = 0;
const check = (n: string, c: boolean, x = "") => { if (!c) fails++; console.log(c ? "PASS" : "FAIL", n, x); };
const players = (n: number) => Array.from({ length: n }, (_, i) => ({ playerId: `p${i}`, name: `P${i}`, bot: true }));

const s = validSettings({ mode: "team", rules: "family", pieces: 6, seats: 6 });
check("6 seats is always single + standard + 4 pieces", s.mode === "single" && s.rules === "standard" && s.pieces === 4);
check("4-player board unchanged", G4.track === 52 && G4.fin === FINISH && G4.home === 52);
check("6-player board: 78 squares, home after 76", G6.track === 78 && G6.last === 76 && G6.home === 78 && G6.fin === 83);

const g0 = newGame(s, players(6));
check("six colours dealt", g0.seats.map((x) => x.color).join() === "0,1,2,3,4,5");
check("geometry follows the room", geometryOf(g0) === G6);
check("purple starts at square 52", absFor(g0, 4, 0) === 52 && absFor(g0, 5, 26) === (65 + 26) % 78);

// a 4-player game right after must still use the small board (the engine switches per game)
const g4 = newGame(validSettings({ mode: "single", rules: "standard", pieces: 4, seats: 4 }), players(4));
g4.pieces[0].pos = 50; g4.dice = 2; g4.phase = "move"; g4.moves = legalMoves(g4);
check("4p piece at 50 + 2 goes into the home column", g4.moves.some((m) => m.pieces[0] === 0 && m.to === 53));
g0.pieces[0].pos = 50; g0.dice = 2; g0.phase = "move"; g0.moves = legalMoves(g0);
check("6p piece at 50 + 2 stays on the track", g0.moves.some((m) => m.pieces[0] === 0 && m.to === 52));

let finishedAll = 0, longest = 0;
for (let k = 0; k < 30; k++) {
  const g: GameState = newGame(s, players(6));
  let steps = 0;
  while (g.phase !== "over" && steps < 20000) {
    steps++;
    if (g.phase === "roll") applyRoll(g, 1 + Math.floor(Math.random() * 6));
    else { const m = autoMove(g); if (!m) break; applyMove(g, m.id); }
  }
  longest = Math.max(longest, steps);
  if (g.phase === "over" && g.places?.length === 6 && new Set(g.places).size === 6) finishedAll++;
}
check("30 random six-player games all end with six places", finishedAll === 30, `${finishedAll}/30, longest ${longest} steps`);
process.exit(fails ? 1 : 0);
