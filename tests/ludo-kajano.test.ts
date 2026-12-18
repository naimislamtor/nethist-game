// Family "kajano" (push-back) rules:
//  1. a pushed-back piece must go once round the board (past its own start) before it can go home again;
//  2. once any of a player's pieces is home, that player can't push back any more;
//  3. team play: a player who gets all pieces home hands the unused push-backs to the partner.
import { applyMove, legalMoves, newGame, validSettings, kajanoOff, FINISH, HOME_FIRST, LAST_TRACK, BEFORE_START, type GameState } from "../packages/shared/src/ludo.ts";
let fails = 0;
const check = (n: string, c: boolean, x = "") => { if (!c) fails++; console.log(c ? "PASS" : "FAIL", n, x); };
const players = (n: number) => Array.from({ length: n }, (_, i) => ({ playerId: `p${i}`, name: `P${i}`, bot: false }));
const roll = (g: GameState, d: number) => { g.dice = d; g.phase = "move"; g.moves = legalMoves(g); return g.moves; };

// 1. lap rule
{
  const g = newGame(validSettings({ mode: "single", seats: 2, rules: "family", pieces: 4 }), players(2));
  const me = g.pieces.filter((p) => p.color === g.seats[0].color);
  me[0].pos = HOME_FIRST + 1; // 53, inside the home column
  let ms = roll(g, 3);
  const k = ms.find((m) => m.kind === "kajano");
  check("kajano offered from the home column", !!k);
  applyMove(g, k!.id); // 53 -> 52 -> 50 -> 51
  check("piece is back on the board and owes a lap", me[0].pos === BEFORE_START && me[0].lap === true, `pos ${me[0].pos}`);
  // from 50 a normal piece would enter home; a lapping piece must keep going round
  g.turn = 0; me[0].pos = LAST_TRACK;
  ms = roll(g, 2);
  const s = ms.find((m) => m.kind === "single" && m.pieces[0] === me[0].id);
  check("lapping piece at 50 does not enter home", s?.to === 0, `to ${s?.to}`);
  applyMove(g, s!.id);
  check("passing the start square clears the lap", me[0].lap === false);
  g.turn = 0; me[0].pos = LAST_TRACK;
  ms = roll(g, 2);
  check("after the lap, it goes home from 50", ms.find((m) => m.kind === "single" && m.pieces[0] === me[0].id)?.to === HOME_FIRST + 1);
}

// 2. otha switches push-backs off
{
  const g = newGame(validSettings({ mode: "single", seats: 2, rules: "family", pieces: 4 }), players(2));
  const me = g.pieces.filter((p) => p.color === g.seats[0].color);
  check("push-backs = number of pieces", g.seats[0].kajanoLeft === 4);
  me[0].pos = 54; me[1].pos = FINISH;
  check("kajanoOff after one piece is home", kajanoOff(g, 0));
  const ms = roll(g, 2);
  check("no kajano once a piece is home", !ms.some((m) => m.kind === "kajano"), ms.map((m) => m.kind).join(","));
}

// 3. team hand-over
{
  const g = newGame(validSettings({ mode: "team", seats: 4, rules: "family", pieces: 4 }), players(4));
  const me = g.pieces.filter((p) => p.color === g.seats[0].color);
  g.seats[0].kajanoLeft = 2; // used two already
  me[0].pos = FINISH; me[1].pos = FINISH; me[2].pos = FINISH; me[3].pos = 55;
  const partnerBefore = g.seats[2].kajanoLeft;
  const ms = roll(g, 2);
  const fin = ms.find((m) => m.to === FINISH);
  applyMove(g, fin!.id);
  check("partner gets the unused push-backs", g.seats[2].kajanoLeft === partnerBefore + 2 && g.seats[0].kajanoLeft === 0, `partner ${g.seats[2].kajanoLeft}`);
}
process.exit(fails ? 1 : 0);
