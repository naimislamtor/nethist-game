// Profiles test: Ludo colour choice + emoji, stats saved after a game, the profile card, changing the name.
// Run the mock (mock-supabase.mjs) and the game server on port 8090 first. See tests/README.md.
import WebSocket from "ws";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0; const check = (n, c, x = "") => { if (!c) fails++; console.log(c ? "PASS" : "FAIL", n, x); };
const open = (t) => new Promise((r) => { const ws = new WebSocket("ws://localhost:8090/ws"); const c = { ws, got: [], room: null, chess: null, errs: [], you: null, card: null, emojis: [] };
  ws.on("message", (d) => { const m = JSON.parse(d); c.got.push(m);
    if (m.type === "room") c.room = m.room; if (m.type === "chess") c.chess = m.room; if (m.type === "error") c.errs.push(m.message);
    if (m.type === "welcome" || m.type === "you") c.you = m.you; if (m.type === "profileCard") c.card = m.card; if (m.type === "ludoEmoji") c.emojis.push(m); });
  ws.on("open", () => { ws.send(JSON.stringify({ type: "hello", protocol: 1, name: "x", token: t })); setTimeout(() => r(c), 500); }); });
const s = async (c, m, w = 150) => { c.ws.send(JSON.stringify(m)); await sleep(w); };
const id = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;

const A = await open("tok-31"), B = await open("tok-32");
// ---- Ludo, two players choose colours ----
await s(A, { type: "createRoom", settings: { mode: "single", seats: 2, rules: "family", pieces: 4 }, visibility: "private", entryFee: 0 }, 300);
await s(B, { type: "joinRoom", code: A.room.code }, 300);
check("default colours red + yellow", JSON.stringify(A.room.colors) === "[0,2]", JSON.stringify(A.room.colors));
await s(A, { type: "pickColor", color: 3 });
check("I pick blue", JSON.stringify(B.room.colors) === "[3,2]", JSON.stringify(B.room.colors));
await s(B, { type: "pickColor", color: 3 });
check("can't take the other player's colour", B.errs.at(-1)?.includes("opponent") && B.room.colors[1] === 2);
await s(B, { type: "pickColor", color: 1 });
await s(A, { type: "startGame" }, 300);
check("game uses the picked colours", A.room.game?.seats.map((x) => x.color).join() === "3,1", A.room.game?.seats.map((x) => x.color).join());
await s(A, { type: "pickColor", color: 0 });
check("no colour change during the game", A.errs.at(-1)?.includes("before the game"));
await s(A, { type: "ludoEmoji", emoji: "😂" });
check("ludo emoji reaches both", A.emojis.at(-1)?.emoji === "😂" && B.emojis.at(-1)?.from === id(31));
await s(A, { type: "leaveRoom" }, 300); await s(B, { type: "leaveRoom" }, 300);

// ---- a chess game: B resigns, A wins ----
await s(A, { type: "chessCreate", visibility: "private" }, 300);
await s(B, { type: "chessJoin", code: A.chess.code }, 300);
await s(B, { type: "chessResign" }, 400);
await s(A, { type: "profileGet", userId: id(31) }, 400);
const chessA = A.card?.stats.find((x) => x.game === "chess");
check("winner's card: chess 1 played, 1 won", chessA?.played === 1 && chessA?.wins === 1, JSON.stringify(A.card));
await s(A, { type: "profileGet", userId: id(32) }, 400);
const chessB = A.card?.stats.find((x) => x.game === "chess");
check("loser's card: chess 1 played, 0 won", chessB?.played === 1 && chessB?.wins === 0 && A.card.friend === "friend", JSON.stringify(A.card));
await s(A, { type: "profileGet", userId: "bot-XXXX-1" }, 300);
check("a bot gets a plain card", A.card?.id === "bot-XXXX-1" && A.card.noAccount === true);

// ---- change the name ----
await s(A, { type: "nameSet", name: "  New   Name " }, 400);
check("name changed now", A.you?.name === "New Name", A.you?.name);
A.ws.close(); await sleep(300);
const A2 = await open("tok-31");
check("new name kept after logging in again", A2.you?.name === "New Name", A2.you?.name);
await s(A2, { type: "nameSet", name: "x" }, 300);
check("too short name refused", A2.you?.name === "New Name");
// ---- a picture in chat ----
const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(400, 7)]).toString("base64");
await s(A2, { type: "picSend", to: id(32), mime: "image/jpeg", data: jpeg }, 500);
const dm = B.got.filter((m) => m.type === "dm").at(-1)?.message;
check("picture reaches the friend as a picture", dm?.text === "📷" && !!dm.pic && dm.from === id(31), JSON.stringify(dm));
await s(A2, { type: "picSend", to: id(32), mime: "image/jpeg", data: Buffer.alloc(400, 1).toString("base64") }, 300);
check("a file that isn't a picture is refused", A2.errs.at(-1)?.includes("picture"));
await s(A2, { type: "chessLeave" }); await s(B, { type: "chessLeave" });
for (const c of [A2, B]) c.ws.close();
process.exit(fails ? 1 : 0);
