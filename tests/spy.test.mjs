// Who is Spy server test: run the mock and the game server with SPY_TEST_MS=1500 on port 8090 first.
import WebSocket from "ws";
import { SPY_WORDS } from "../packages/shared/src/spy.ts";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fails = 0; const check = (n, c, x = "") => { c ? pass++ : fails++; console.log(c ? "PASS" : "FAIL", n, x); };
const open = (t, id) => new Promise((r) => { const ws = new WebSocket("ws://localhost:8090/ws"); const c = { id, ws, got: [], room: null, errs: [], emojis: [] };
  ws.on("message", (d) => { const m = JSON.parse(d); c.got.push(m); if (m.type === "spy") c.room = m.room; if (m.type === "error") c.errs.push(m.message); if (m.type === "spyEmoji") c.emojis.push(m.emoji); });
  ws.on("open", () => { ws.send(JSON.stringify({ type: "hello", protocol: 1, name: "x", token: t })); setTimeout(() => r(c), 500); }); });
const until = async (f, ms = 15000) => { const t = Date.now(); while (!f() && Date.now() - t < ms) await sleep(50); };
const s = async (c, m, w = 120) => { c.ws.send(JSON.stringify(m)); await sleep(w); };
const uid = (n) => `00000000-0000-0000-0000-0000000000${n}`;
const P = [];
for (const n of [41, 42, 43, 44, 45]) P.push(await open(`tok-${n}`, uid(n)));
const [A, B, C, D, E] = P;

await s(A, { type: "spyCreate", visibility: "public" }, 400);
check("room waiting", A.room?.phase === "waiting" && A.room.players.length === 1);
check("public list", B.got.filter((m) => m.type === "publicSpy").at(-1)?.rooms.some((r) => r.code === A.room.code));
const code = A.room.code;
await s(B, { type: "spyJoin", code }); await s(C, { type: "spyJoin", code });
await s(A, { type: "spyStart" });
check("needs 4 players", A.errs.at(-1)?.includes("at least 4"));
await s(D, { type: "spyJoin", code });
await s(B, { type: "spyStart" });
check("only host starts", B.errs.at(-1)?.includes("host"));
await s(A, { type: "spyStart" }, 300);
const four = [A, B, C, D];
check("game on, clue phase", four.every((c) => c.room.phase === "clue" && c.room.round === 1));
check("everyone has a word", four.every((c) => c.room.word && c.room.word.pair === A.room.word.pair));
const sides = four.map((c) => c.room.word.side);
const spySide = [0, 1].find((x) => sides.filter((y) => y === x).length === 1);
check("exactly one spy word", spySide !== undefined, sides.join(","));
const spy = four.find((c) => c.room.word.side === spySide);
check("roles hidden", four.every((c) => c.room.players.every((p) => p.role === null)));
await s(E, { type: "spyJoin", code });
check("can't join a running game", E.errs.at(-1)?.includes("started"));

const byId = (id) => P.find((c) => c.id === id);
const speaker = () => byId(A.room.players[A.room.turn].id);
const notSpeaker = four.find((c) => c !== speaker());
await s(notSpeaker, { type: "spyClue", text: "hello" });
check("not your turn", notSpeaker.errs.at(-1)?.includes("not your turn"));
{ const sp = speaker(); const w = SPY_WORDS[sp.room.word.pair].en[sp.room.word.side];
  await s(sp, { type: "spyClue", text: `it is ${w.toLowerCase()} really` });
  check("can't say your own word", sp.errs.at(-1)?.includes("Don't say")); }
for (let k = 0; k < 4; k++) await s(speaker(), { type: "spyClue", text: `clue ${k}` });
check("all spoke, vote phase", A.room.phase === "vote" && A.room.players.every((p) => p.clues.length === 1));
await s(A, { type: "spyEmoji", emoji: "🔥" }); await s(B, { type: "spyChat", text: "who?" });
check("emoji + chat", C.emojis.at(-1) === "🔥" && C.room.chat.at(-1)?.text === "who?");
await s(A, { type: "spyVote", who: A.id });
check("can't vote for yourself", A.errs.at(-1)?.includes("can't vote"));
// everyone votes for the spy (the spy votes skip) -> civilians win
for (const c of four) await s(c, { type: "spyVote", who: c === spy ? "skip" : spy.id });
check("reveal: spy is out", A.room.phase === "reveal" && A.room.result?.out === spy.id && A.room.result.tally[spy.id] === 3);
await sleep(700);
check("civilians win", A.room.phase === "over" && A.room.winner === "civ");
check("words shown at the end", A.room.words?.[1].side === spySide && A.room.players.find((p) => p.id === spy.id).role === "spy");

// game 2: tie vote -> nobody out; then timeouts; spy wins when spies >= civilians
await s(E, { type: "spyJoin", code }, 200);
check("5th joins after the game", A.room.players.length === 5);
await s(A, { type: "spyStart" }, 300);
const five = P;
const spy2 = five.find((c) => { const sides = five.map((x) => x.room.word.side); return sides.filter((y) => y === c.room.word.side).length === 1; });
check("game 2 one spy", !!spy2);
check("round 1", A.room.round === 1 && A.room.phase === "clue");
// nobody speaks: the clock runs out for each speaker
await until(() => A.room.phase === "vote");
check("timeouts move to vote", A.room.phase === "vote" && A.room.players.every((p) => p.clues[0] === null), A.room.phase);
const civs = five.filter((c) => c !== spy2);
// split 2-2 between two civilians, spy skips -> tie, nobody out
await s(civs[0], { type: "spyVote", who: civs[1].id }); await s(civs[1], { type: "spyVote", who: civs[0].id });
await s(civs[2], { type: "spyVote", who: civs[1].id }); await s(civs[3], { type: "spyVote", who: civs[0].id });
await s(spy2, { type: "spyVote", who: "skip" });
check("tie: nobody out", A.room.phase === "reveal" && A.room.result.out === null);
await until(() => A.room.phase === "clue");
check("round 2 starts", A.room.round === 2 && A.room.phase === "clue");
// vote out civilians until the spy wins: round 2 vote civs[0] out
for (let k = 0; k < 5; k++) { const sp = speaker(); if (A.room.phase !== "clue") break; await s(sp, { type: "spyClue", text: "something" }); }
for (const c of five) if (c !== civs[0]) await s(c, { type: "spyVote", who: civs[0].id });
await s(civs[0], { type: "spyVote", who: "skip" });
check("civilian out, role shown", A.room.result?.out === civs[0].id && A.room.players.find((p) => p.id === civs[0].id).role === "civ");
await until(() => A.room.phase === "clue");
check("round 3", A.room.round === 3 && A.room.phase === "clue" && A.room.players.filter((p) => p.alive).length === 4);
await s(civs[0], { type: "spyClue", text: "ghost" });
// the out player never speaks: 3 alive civs + spy speak
for (let k = 0; k < 4; k++) { if (A.room.phase !== "clue") break; await s(speaker(), { type: "spyClue", text: "x" }); }
check("out player skipped in turns", A.room.phase === "vote");
await s(civs[0], { type: "spyVote", who: spy2.id });
check("out player can't vote", civs[0].errs.at(-1)?.includes("out"));
// a civilian (not the observer) leaves -> 2 civs vs 1 spy; vote one civ out -> 1 vs 1 -> spy wins
const alive = civs.slice(1);
const leaver = alive.find((c) => c !== A) ;
const [L1, L2] = alive.filter((c) => c !== leaver);
const O = spy2; // watch from the spy's seat
await s(leaver, { type: "spyLeave" }, 200);
check("leaver removed", O.room.players.length === 4);
await s(L1, { type: "spyVote", who: L2.id }); await s(L2, { type: "spyVote", who: L1.id }); await s(spy2, { type: "spyVote", who: L1.id });
await sleep(700);
check("spy wins", O.room.phase === "over" && O.room.winner === "spy", `${O.room.phase} ${O.room.winner}`);
const X = [A, ...civs].find((c) => c !== leaver && c.room);
await s(X, { type: "createRoom", settings: { mode: "single", seats: 2, rules: "standard", pieces: 4 }, visibility: "public", entryFee: 0 });
check("ludo blocked while in spy room", X.errs.at(-1)?.includes("other game"));
console.log(`${pass} pass, ${fails} fail`);
process.exit(fails ? 1 : 0);
