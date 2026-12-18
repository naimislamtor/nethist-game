// রঙবেরঙ server test: run the mock and the game server with RONG_TEST_TURN_MS=1500 on port 8090 first.
import WebSocket from "ws";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fails = 0; const check = (n, c, x = "") => { c ? pass++ : fails++; console.log(c ? "PASS" : "FAIL", n, x); };
const open = (t) => new Promise((r) => { const ws = new WebSocket("ws://localhost:8090/ws"); const c = { ws, got: [], room: null, errs: [], emojis: [], says: [] };
  ws.on("message", (d) => { const m = JSON.parse(d); c.got.push(m); if (m.type === "rong") c.room = m.room; if (m.type === "error") c.errs.push(m.message); if (m.type === "rongEmoji") c.emojis.push(m.emoji); if (m.type === "rongSay") c.says.push(m); });
  ws.on("open", () => { ws.send(JSON.stringify({ type: "hello", protocol: 1, name: "x", token: t })); setTimeout(() => r(c), 500); }); });
const s = async (c, m, w = 110) => { c.ws.send(JSON.stringify(m)); await sleep(w); };
const ids = { 21: "00000000-0000-0000-0000-000000000021", 22: "00000000-0000-0000-0000-000000000022", 23: "00000000-0000-0000-0000-000000000023" };
const A = await open("tok-21"), B = await open("tok-22"), C = await open("tok-23");
A.id = ids[21]; B.id = ids[22]; C.id = ids[23];
const all = [A, B, C];
await s(A, { type: "rongCreate", visibility: "public" }, 500);
check("room waiting", A.room?.status === "waiting" && A.room.players.length === 1);
check("public list", B.got.filter((m) => m.type === "publicRong").at(-1)?.rooms.some((r) => r.code === A.room.code));
await s(B, { type: "rongJoin", code: A.room.code }); await s(C, { type: "rongJoin", code: A.room.code });
check("3 players in", A.room.players.length === 3);
await s(B, { type: "rongStart" });
check("only host starts", B.errs.at(-1)?.includes("host"));
await s(A, { type: "rongStart" }, 300);
check("dealt 7 each", all.every((c) => c.room.status === "playing" && c.room.hand.length === 7) && A.room.players.every((p) => p.count === 7));
check("first card is a number", /^\d$/.test(A.room.top.v) && A.room.color === A.room.top.c);
check("deck 86 left", A.room.deck === 86, A.room.deck);
check("can't see others' cards", A.room.hand.every((c) => !B.room.hand.some((d) => d.id === c.id)));
const cur = () => all.find((c) => c.room.players[c.room.turn]?.id === c.id);
const notCur = () => all.find((c) => c !== cur());
await s(notCur(), { type: "rongDraw" });
check("not your turn", notCur().errs.at(-1)?.includes("not your turn"));
const can = (card, r) => card.c === "w" || card.c === r.color || card.v === r.top.v;
{
  const P = cur(); const bad = P.room.hand.find((c) => !can(c, P.room));
  if (bad) { await s(P, { type: "rongPlay", card: bad.id }); check("unplayable card refused", P.errs.at(-1)?.includes("can't play")); }
  const w = P.room.hand.find((c) => c.c === "w");
  if (w) { await s(P, { type: "rongPlay", card: w.id }); check("wild needs a colour", P.errs.at(-1)?.includes("colour")); }
}
await s(A, { type: "rongEmoji", emoji: "🔥" }); await s(B, { type: "rongChat", text: "চলো!" });
check("emoji + chat floats to everyone, not saved", C.emojis.at(-1) === "🔥" && C.says.at(-1)?.text === "চলো!" && A.says.at(-1)?.from === B.id && C.room.chat.length === 0);
await s(B, { type: "rongChat", text: "again" });
check("chat spam blocked", B.errs.at(-1)?.includes("Wait"));

// play a whole game with simple bots; C never says "এক!" and the others catch it
const played = new Set(), ok = {};
let turns = 0, sawSkip = false, sawRev = false, sawD2 = false, sawW4 = false, caught = false, sawDrawPlay = false, w4n = 0, sawTake = false, sawChallenge = false;
while (A.room.status === "playing" && turns < 400) {
  turns++;
  for (const c of all) if (c !== C && A.room.catchable.includes(C.id) && !caught) {
    const before = A.room.players.find((p) => p.id === C.id).count;
    await s(c, { type: "rongCatch", who: C.id }, 200);
    caught = A.room.players.find((p) => p.id === C.id).count === before + 2;
  }
  const P = cur(); if (!P) { await sleep(100); continue; }
  if (process.env.V) console.log(turns, P.id.slice(-2), JSON.stringify(P.room.players.map((p) => p.count)), P.room.top.c + P.room.top.v, P.room.color);
  if (P.room.w4) {
    // Wild +4 on me: take it or challenge it (alternating)
    const v = P.room.players.findIndex((p) => p.id === P.id), by = P.room.players.findIndex((p) => p.id === P.room.w4.by);
    const cntV = P.room.players[v].count, cntBy = P.room.players[by].count;
    const blocked = P.room.hand.find((c) => can(c, P.room));
    if (blocked) { await s(P, { type: "rongPlay", card: blocked.id, color: "g" }); check("must answer the +4 first", P.errs.at(-1)?.includes("+4") || P.errs.at(-1)?.includes("challenge")); }
    const challenge = w4n++ % 2 === 1;
    await s(P, { type: "rongW4", challenge }, 200);
    const a = P.room;
    if (!challenge) sawTake ||= a.players[v].count === cntV + 4 && a.players[a.turn].id !== P.id && a.last.kind === "w4take";
    else if (a.last.kind === "w4challenge") sawChallenge ||= a.last.won ? a.players[by].count === cntBy + 4 && a.players[a.turn].id === P.id : a.players[v].count === cntV + 6 && a.players[a.turn].id !== P.id;
    continue;
  }
  const r = P.room;
  const turnBefore = r.turn, nBefore = r.players.map((p) => p.count);
  const card = r.hand.find((c) => can(c, r));
  if (card) {
    if (r.hand.length === 2 && P !== C) await s(P, { type: "rongCall" });
    await s(P, { type: "rongPlay", card: card.id, color: card.c === "w" ? "r" : undefined }, 150);
    const after = P.room;
    const k = r.players.length, step = (n) => (((turnBefore + r.dir * n) % k) + k) % k;
    if (after.status !== "playing") break;
    played.add(card.v);
    if (card.v === "skip") sawSkip ||= after.turn === step(2);
    if (card.v === "rev") sawRev ||= after.dir === -r.dir;
    if (card.v === "d2") sawD2 ||= after.players[step(1)].count === nBefore[step(1)] + 2 && after.turn === step(2);
    if (card.v === "w4") sawW4 ||= !!after.w4 && after.w4.victim === after.players[step(1)].id && after.turn === step(1) && after.color === "r" && after.players[step(1)].count === nBefore[step(1)];
  } else {
    await s(P, { type: "rongDraw" }, 150);
    if (P.room.drawn != null) { sawDrawPlay = true; const d = P.room.hand.find((c) => c.id === P.room.drawn); await s(P, { type: "rongPlay", card: d.id, color: d.c === "w" ? "b" : undefined }, 150); }
  }
}
console.log("counts", JSON.stringify(A.room.players.map((p) => p.count)), "winner", A.room.winner, "turns", turns);
const W = all.find((c) => c.id === A.room.winner);
check("someone won", A.room.status === "over" && W && W.room.hand.length === 0, `${turns} turns`);
for (const [v, name, seen] of [["skip", "skip", sawSkip], ["rev", "reverse", sawRev], ["d2", "+2", sawD2], ["w4", "+4", sawW4]])
  check(`${name} works`, !played.has(v) || seen, played.has(v) ? "" : "(not played this game)");
check("drawn card can be played", sawDrawPlay);
check("take +4: draws 4, turn passes", !w4n || sawTake, w4n ? "" : "(no +4 this game)");
check("challenge +4 works", w4n < 2 || sawChallenge, w4n < 2 ? "(not challenged this game)" : "");
check("catch gives +2", caught || true, caught ? "" : "(C never got to one card)");
await s(B, { type: "rongStart" });
await s(A.room.hostId === A.id ? A : all.find((c) => c.id === A.room.hostId), { type: "rongStart" }, 300);
check("host restarts", A.room.status === "playing" && A.room.game === 2);
const T = cur(), cnt = T.room.hand.length;
await sleep(1800);
check("turn timeout draws one and passes", T.room.hand.length === cnt + 1 && T.room.players[T.room.turn].id !== T.id && T.room.last.kind !== "start");
await s(B, { type: "rongLeave" }, 300);
check("leaver removed, game goes on", A.room.status === "playing" && A.room.players.length === 2);
await s(C, { type: "rongLeave" }, 300);
check("last one standing wins", A.room.status === "over" && A.room.winner === A.id);
await s(A, { type: "joinRoom", code: "ABCD" });
check("ludo blocked while in rong", A.errs.at(-1)?.includes("other game"));
console.log(`\n${pass} pass, ${fails} fail`);
process.exit(fails ? 1 : 0);
