// "Open to all" matchmaking: a second player who taps "new game (open to all)" sits down with
// the player already waiting instead of making a second empty room. Run the mock and the server on 8090 first.
import WebSocket from "ws";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fails = 0; const check = (n, c, x = "") => { c ? pass++ : fails++; console.log(c ? "PASS" : "FAIL", n, x); };
const open = (t) => new Promise((r) => { const ws = new WebSocket("ws://localhost:8090/ws"); const c = { ws, st: {}, errs: [] };
  ws.on("message", (d) => { const m = JSON.parse(d); if (["chess", "sholo", "rong", "room", "spy"].includes(m.type)) c.st[m.type] = m.room; if (m.type === "error") c.errs.push(m.message); });
  ws.on("open", () => { ws.send(JSON.stringify({ type: "hello", protocol: 1, name: "x", token: t })); setTimeout(() => r(c), 500); }); });
const s = async (c, m, w = 250) => { c.ws.send(JSON.stringify(m)); await sleep(w); };
const [A, B, C, D] = [await open("tok-71"), await open("tok-72"), await open("tok-73"), await open("tok-74")];

for (const g of ["chess", "sholo"]) {
  await s(A, { type: `${g}Create`, visibility: "public" });
  await s(B, { type: `${g}Create`, visibility: "public" });
  check(`${g}: second player joins the waiting room and the game starts`, A.st[g]?.code === B.st[g]?.code && A.st[g]?.status === "playing", JSON.stringify([A.st[g]?.code, B.st[g]?.code, A.st[g]?.status]));
  await s(A, { type: `${g}Leave` }); await s(B, { type: `${g}Leave` });
  await s(C, { type: `${g}Create`, visibility: "private" });
  await s(D, { type: `${g}Create`, visibility: "public" });
  check(`${g}: private rooms are never matched`, C.st[g]?.code !== D.st[g]?.code);
  await s(C, { type: `${g}Leave` }); await s(D, { type: `${g}Leave` });
}
await s(A, { type: "rongCreate", visibility: "public" });
await s(B, { type: "rongCreate", visibility: "public" });
await s(C, { type: "rongCreate", visibility: "public" });
check("rong: everyone lands in one room", A.st.rong?.code === B.st.rong?.code && B.st.rong?.code === C.st.rong?.code && A.st.rong.players.length === 3);
for (const c of [A, B, C]) await s(c, { type: "rongLeave" });

const settings = { mode: "single", seats: 2, rules: "standard", pieces: 4 };
await s(A, { type: "createRoom", settings, visibility: "public", entryFee: 0 });
await s(B, { type: "createRoom", settings: { ...settings, seats: 4 }, visibility: "public", entryFee: 0 });
check("ludo: different settings = different room", A.st.room?.code !== B.st.room?.code);
await s(C, { type: "createRoom", settings, visibility: "public", entryFee: 0 }, 600);
check("ludo: same settings joins and starts when full", C.st.room?.code === A.st.room?.code && !!A.st.room?.game && A.st.room.game.phase !== "over", JSON.stringify([A.st.room?.code, C.st.room?.code, !!A.st.room?.game, A.errs.at(-1), C.errs.at(-1)]));
console.log(`${pass} pass, ${fails} fail`);
process.exit(fails ? 1 : 0);
