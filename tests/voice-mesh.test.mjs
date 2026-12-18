// Live voice: three players in one Ludo room must all connect to each other (real WebRTC in
// headless Chromium with a fake mic). Needs the test server (8090) and the web app (vite on 5174).
// Uses Playwright: PW=<path to playwright or playwright-core> and CHROME=<browser path> if not installed here.
const { chromium } = await import(process.env.PW ?? "playwright");
const WEB = process.env.WEB ?? "http://localhost:5174";
const WS = process.env.WS ?? "ws://localhost:8090/ws";
let pass = 0, fail = 0;
const check = (name, ok, info = "") => { ok ? pass++ : fail++; console.log(`${ok ? "PASS" : "FAIL"} ${name} ${ok ? "" : info}`); };

const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", "--autoplay-policy=no-user-gesture-required"] });
const ctx = await browser.newContext({ permissions: ["microphone"] });
const pages = [];
for (let i = 0; i < 3; i++) { const p = await ctx.newPage(); p.on("console", (m) => { if (/server says|error/i.test(m.text())) console.log("  page:", m.text()); }); await p.goto(WEB + "/?voice-test"); pages.push(p); }

// each page: its own connection + its own voice client (the app's code)
const setup = (p, name, code) => p.evaluate(async ({ WS, name, code }) => {
  const { VoiceClient } = await import("/src/voice/rtc.ts");
  const v = new VoiceClient();
  const ws = new WebSocket(WS);
  await new Promise((r) => ws.addEventListener("open", r));
  const send = (m) => ws.send(JSON.stringify(m));
  v.setSend(send);
  let roomCode = null;
  ws.addEventListener("message", (e) => {
    const m = JSON.parse(e.data);
    if (m.type === "welcome") { v.setMe(m.you.id); window.__me = m.you.id; }
    if (m.room?.code) roomCode = m.room.code;
    if (m.type === "error") console.log("server says", m.message ?? JSON.stringify(m));
    v.handle(m);
  });
  send({ type: "hello", protocol: 1, name, guestKey: crypto.randomUUID().replace(/-/g, "") });
  await new Promise((r) => setTimeout(r, 400));
  if (code) send({ type: "joinRoom", code });
  else send({ type: "createRoom", settings: { mode: "single", rules: "standard", pieces: 4, seats: 3 }, visibility: "public" });
  for (let i = 0; i < 20 && !roomCode; i++) await new Promise((r) => setTimeout(r, 150));
  window.__v = v; window.__ws = ws; window.__code = roomCode;
  return roomCode;
}, { WS, name, code });

const code = await setup(pages[0], "Yellow");
check("room made", !!code, String(code));
await setup(pages[1], "Red", code);
await setup(pages[2], "Green", code);
for (const p of pages) await p.evaluate(async () => { window.__v.setRoom("ludo:" + window.__code); await window.__v.setMic(true); });

// sound really arrives: each phone gets audio from both others
const audioIn = () => Promise.all(pages.map((p) => p.evaluate(async () => {
  const count = async () => {
    const out = [];
    for (const peer of window.__v["peers"].values()) {
      const st = await peer.pc.getStats();
      st.forEach((s) => { if (s.type === "inbound-rtp" && s.kind === "audio") out.push(s.packetsReceived); });
    }
    return out;
  };
  const a = await count();
  await new Promise((r) => setTimeout(r, 1500));
  const b = await count();
  return b.filter((n, i) => n - (a[i] ?? 0) > 20).length; // still flowing
})));
const links = () => Promise.all(pages.map((p) => p.evaluate(() => window.__v.state.linked.size)));
let l = [];
for (let i = 0; i < 30; i++) { l = await links(); if (l.every((n) => n === 2)) break; await new Promise((r) => setTimeout(r, 500)); }
check("all three hear each other (2 links each)", l.every((n) => n === 2), JSON.stringify(l));

let audio = await audioIn();
check("audio flows from both others on every phone", audio.every((n) => n === 2), JSON.stringify(audio));

// green drops off the internet for a moment and comes back: everyone reconnects
await pages[2].evaluate(async () => { window.__v.rejoin(); await new Promise((r) => setTimeout(r, 300)); await window.__v.setMic(true); });
for (let i = 0; i < 30; i++) { l = await links(); if (l.every((n) => n === 2)) break; await new Promise((r) => setTimeout(r, 500)); }
check("after one player rejoins, all three connect again", l.every((n) => n === 2), JSON.stringify(l));

audio = await audioIn();
check("after the rejoin, audio flows both ways again", audio.every((n) => n === 2), JSON.stringify(audio));

await browser.close();
console.log(`${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
