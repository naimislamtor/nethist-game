// Plays many bot-vs-bot games to check the rules engine never gets stuck.
// Run: npx tsx scripts/simulate-ludo.ts
import { newGame, applyRoll, applyMove, autoMove, FINISH, type LudoSettings } from "../packages/shared/src/ludo";

const configs: LudoSettings[] = [
  { mode: "single", rules: "standard", pieces: 4, seats: 2 },
  { mode: "single", rules: "standard", pieces: 4, seats: 4 },
  { mode: "team", rules: "standard", pieces: 4, seats: 4 },
  { mode: "single", rules: "family", pieces: 6, seats: 2 },
  { mode: "single", rules: "family", pieces: 4, seats: 3 },
  { mode: "team", rules: "family", pieces: 6, seats: 4 },
];
let failures = 0;
for (const s of configs) {
  const stats = { games: 0, turns: 0, jor: 0, kajano: 0, cuts: 0, maxTurns: 0 };
  for (let n = 0; n < 500; n++) {
    const g = newGame(s, Array.from({ length: s.seats }, (_, i) => ({ playerId: "b" + i, name: "Bot" + i, bot: true })));
    let steps = 0;
    while (g.phase !== "over" && steps < 20000) {
      steps++;
      if (g.phase === "roll") applyRoll(g, 1 + Math.floor(Math.random() * 6));
      else {
        const m = Math.random() < 0.3 ? g.moves[Math.floor(Math.random() * g.moves.length)] : autoMove(g)!;
        if (m.kind === "jor") stats.jor++;
        if (m.kind === "kajano") stats.kajano++;
        stats.cuts += m.cuts.length;
        applyMove(g, m.id);
      }
      for (const p of g.pieces) if (p.pos < -1 || p.pos > FINISH) throw new Error("bad pos " + JSON.stringify(p));
      for (const p of g.pieces) if (p.jor && g.pieces[p.jor.with].pos !== p.pos) throw new Error("jor split apart " + JSON.stringify(p));
      for (const s of g.seats) if (s.kajanoLeft < 0) throw new Error("kajano below zero");
    }
    if (g.phase !== "over") { failures++; continue; }
    stats.games++; stats.turns += steps; stats.maxTurns = Math.max(stats.maxTurns, steps);
  }
  console.log(`${s.mode}/${s.rules}/${s.pieces}p/${s.seats}seats`, { ...stats, avgSteps: Math.round(stats.turns / stats.games) });
}
console.log(failures ? `FAILED: ${failures} games did not finish` : "all games finished");
