// Family rules: only the four start squares are stops (stars). Classic keeps all eight.
import { applyMove, geometryOf, legalMoves, newGame, validSettings, type GameState, type RulesKind } from "../packages/shared/src/ludo.ts";
let fails = 0;
const check = (n: string, c: boolean, x = "") => { if (!c) fails++; console.log(c ? "PASS" : "FAIL", n, x); };
const game = (rules: RulesKind) => newGame(validSettings({ mode: "single", rules, seats: 2, pieces: 4 }), [0, 1].map((i) => ({ playerId: `p${i}`, name: `P${i}`, bot: false })));
// red moves from 6 to 8 (a side star); the yellow piece there is at its own 34 (26 + 34 = 60 = 8)
const land = (g: GameState) => { g.pieces[0].pos = 6; g.pieces[4].pos = 34; g.dice = 2; g.phase = "move"; g.moves = legalMoves(g); const m = g.moves.find((x) => x.pieces[0] === 0 && x.pieces.length === 1)!; applyMove(g, m.id); return g.pieces[4].pos; };
check("family: stops are the start squares only", [...geometryOf(game("family")).safe].join() === "0,13,26,39");
check("classic: eight stars as before", geometryOf(game("standard")).safe.size === 8);
check("family: a side-star square no longer protects", land(game("family")) === -1);
check("classic: a side star still protects", land(game("standard")) === 34);
const f = game("family"); f.pieces[0].pos = 24; f.pieces[4].pos = 0; f.dice = 2; f.phase = "move"; f.moves = legalMoves(f);
applyMove(f, f.moves.find((x) => x.pieces[0] === 0 && x.pieces.length === 1)!.id);
check("family: a start square still protects", f.pieces[0].pos === 26 && f.pieces[4].pos === 0);
process.exit(fails ? 1 : 0);
