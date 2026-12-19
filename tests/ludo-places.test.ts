// Single play: when one player gets every piece home the game goes on for 2nd, 3rd …
import { applyMove, legalMoves, newGame, validSettings, ranking, removeSeat, FINISH, type GameState } from "../packages/shared/src/ludo.ts";
let fails = 0;
const check = (n: string, c: boolean, x = "") => { if (!c) fails++; console.log(c ? "PASS" : "FAIL", n, x); };
const players = (n: number) => Array.from({ length: n }, (_, i) => ({ playerId: `p${i}`, name: `P${i}`, bot: false }));
const roll = (g: GameState, d: number) => { g.dice = d; g.phase = "move"; g.moves = legalMoves(g); return g.moves; };
const nearlyHome = (g: GameState, seat: number) => {
  const own = g.pieces.filter((p) => p.color === g.seats[seat].color);
  own.forEach((p, k) => { p.pos = k === 0 ? FINISH - 2 : FINISH; });
  return own[0];
};
const finish = (g: GameState, seat: number) => {
  g.turn = seat;
  const p = nearlyHome(g, seat);
  const m = roll(g, 2).find((x) => x.pieces[0] === p.id && x.to === FINISH)!;
  applyMove(g, m.id);
};

{
  const g = newGame(validSettings({ mode: "single", seats: 4, rules: "standard", pieces: 4 }), players(4));
  finish(g, 1);
  check("1st home: game goes on", g.phase !== "over" && g.places?.[0] === 1, `phase ${g.phase}`);
  check("turn moves past the finished player", g.turn === 2, `turn ${g.turn}`);
  check("event says 1st place", g.event?.type === "placed" && g.event.place === 1);
  g.turn = 0;
  // skipping: from seat 0 the next turn never lands on seat 1
  roll(g, 1); const any = g.moves.find((m) => m.kind !== "skip");
  if (g.moves.length === 0) { g.phase = "roll"; }
  finish(g, 3);
  check("2nd home: still going with two left", g.phase !== "over" && g.places?.join() === "1,3");
  finish(g, 0);
  check("3rd home: game over, last one is 4th", g.phase === "over" && g.places?.join() === "1,3,0,2", g.places?.join());
  check("winner is the 1st", g.winners.join() === "1");
  check("ranking follows the places", ranking(g).join() === "1,3,0,2");
  void any;
}
{
  const g = newGame(validSettings({ mode: "single", seats: 2, rules: "standard", pieces: 4 }), players(2));
  finish(g, 0);
  check("two players: first home ends it", g.phase === "over" && g.winners.join() === "0");
}
{
  const g = newGame(validSettings({ mode: "single", seats: 3, rules: "standard", pieces: 4 }), players(3));
  finish(g, 2);
  removeSeat(g, 0);
  check("one finished, one leaves: game over, last racer 2nd", g.phase === "over" && g.places?.join() === "2,1", g.places?.join());
}
process.exit(fails ? 1 : 0);
