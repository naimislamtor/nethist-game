import { useEffect, useRef, useState } from "react";
import { ENTRY_FEES, ROOM_FEE, type LudoSettings, type Player, type PublicRoom, type RoomView, type ServerMessage } from "@game/shared";
import { connect, type Status } from "../connection";
import { currentToken } from "../supabase";
import { Room } from "../game/Room";
import { bn } from "../bn";
import { prizeText } from "../game/prize";

type Chat = { from: string; text: string; at: number };


function Tile({ on, onClick, icon, title, sub }: { on: boolean; onClick: () => void; icon: string; title: string; sub: string }) {
  return (
    <button type="button" className={`tile ${on ? "on" : ""}`} onClick={onClick}>
      <span className="tile-icon">{icon}</span>
      <b>{title}</b>
      <span className="small">{sub}</span>
    </button>
  );
}

export function Lobby({ name, loggedIn, onLeave }: { name: string; loggedIn: boolean; onLeave: () => void }) {
  const [status, setStatus] = useState<Status>("offline");
  const [me, setMe] = useState<Player | null>(null);
  const [online, setOnline] = useState<Player[]>([]);
  const [chat, setChat] = useState<Chat[]>([]);
  const [room, setRoom] = useState<RoomView | null>(null);
  const [ping, setPing] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [code, setCode] = useState("");
  const [showNew, setShowNew] = useState(false);
  const [settings, setSettings] = useState<LudoSettings>({ mode: "single", rules: "family", pieces: 6, seats: 2 });
  const [visibility, setVisibility] = useState<"public" | "private">("public");
  const [entryFee, setEntryFee] = useState<(typeof ENTRY_FEES)[number]>(0);
  const [coins, setCoins] = useState<number | null>(null);
  const [walletOn, setWalletOn] = useState(false);
  const [publicRooms, setPublicRooms] = useState<PublicRoom[]>([]);
  const conn = useRef<ReturnType<typeof connect> | null>(null);

  useEffect(() => {
    const onMessage = (m: ServerMessage) => {
      if (m.type === "welcome") { setMe(m.you); setOnline(m.online); setError(null); setCoins(m.coins); setWalletOn(m.wallet); }
      if (m.type === "coins") setCoins(m.coins);
      if (m.type === "publicRooms") setPublicRooms(m.rooms);
      if (m.type === "presence") setOnline(m.online);
      if (m.type === "chat") setChat((c) => [...c.slice(-49), { from: m.from.name, text: m.text, at: m.at }]);
      if (m.type === "pong") setPing(Date.now() - m.t);
      if (m.type === "room") { setRoom(m.room); setError(null); }
      if (m.type === "error") { setError(m.message); setTimeout(() => setError(null), 4000); }
    };
    const c = connect(name, () => (loggedIn ? currentToken() : Promise.resolve(undefined)), onMessage, setStatus);
    conn.current = c;
    const t = setInterval(() => c.send({ type: "ping", t: Date.now() }), 5000);
    return () => { clearInterval(t); c.close(); };
  }, [name, loggedIn]);

  const send = (m: Parameters<NonNullable<typeof conn.current>["send"]>[0]) => conn.current?.send(m);

  const statusBadge = (
    <span className={`dot ${status}`}>{status === "online" ? "সংযুক্ত" : status === "connecting" ? "সংযোগ হচ্ছে…" : "বিচ্ছিন্ন"}</span>
  );

  if (room && me) {
    return (
      <>
        {error && <p className="error toast">{error}</p>}
        {status !== "online" && <p className="error toast">সংযোগ নেই, আবার চেষ্টা হচ্ছে…</p>}
        <Room room={room} me={me.id} send={send} coins={coins} />
      </>
    );
  }

  const set = (patch: Partial<LudoSettings>) => setSettings((s) => {
    const n = { ...s, ...patch };
    if (n.mode === "team") n.seats = 4;
    if (n.rules === "standard") n.pieces = 4;
    return n;
  });

  return (
    <main className="screen">
      <header>
        <button className="link" onClick={onLeave}>←</button>
        <h1>Lobby</h1>
        {statusBadge}
        {ping !== null && <span className="muted">{ping} ms</span>}
        {coins !== null && <span className="coin-badge">🪙 {bn(coins)}</span>}
      </header>
      {error && <p className="error">{error}</p>}

      <section className="glass-card">
        <h2>🎲 লুডো খেলুন</h2>
        {!showNew ? (
          <div className="stack">
            <button className="btn primary big" onClick={() => setShowNew(true)}>＋ নতুন গেম বানান</button>
            <form className="join" onSubmit={(e) => { e.preventDefault(); if (code.trim().length === 4) send({ type: "joinRoom", code: code.trim().toUpperCase() }); }}>
              <input className="code-input" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} maxLength={4} placeholder="রুম কোড" />
              <button className="btn glass">ঢুকুন →</button>
            </form>
          </div>
        ) : (
          <div className="stack">
            <label>খেলার ধরন</label>
            <div className="tiles two">
              <Tile on={settings.mode === "single"} onClick={() => set({ mode: "single" })} icon="👤" title="একক" sub="সবাই নিজের জন্য" />
              <Tile on={settings.mode === "team"} onClick={() => set({ mode: "team" })} icon="👥" title="জোড়ায়" sub="২ বনাম ২, সঙ্গী মুখোমুখি" />
            </div>
            {settings.mode === "single" && (
              <>
                <label>কতজন খেলবে</label>
                <div className="chips">
                  {([2, 3, 4] as const).map((n) => <button key={n} className={`chip-btn ${settings.seats === n ? "on" : ""}`} onClick={() => set({ seats: n })}>{bn(n)} জন</button>)}
                </div>
              </>
            )}
            <label>নিয়ম</label>
            <div className="tiles two">
              <Tile on={settings.rules === "standard"} onClick={() => set({ rules: "standard" })} icon="🎲" title="সাধারণ" sub="৪ গুটি, চেনা নিয়ম" />
              <Tile on={settings.rules === "family"} onClick={() => set({ rules: "family", pieces: 6 })} icon="👨‍👩‍👧" title="পারিবারিক" sub="জোড়, কাজানো, ৬ গুটি" />
            </div>
            {settings.rules === "family" && (
              <>
                <label>প্রত্যেকের গুটি</label>
                <div className="chips">
                  {([6, 4] as const).map((n) => <button key={n} className={`chip-btn ${settings.pieces === n ? "on" : ""}`} onClick={() => set({ pieces: n })}>{bn(n)}টা</button>)}
                </div>
              </>
            )}
            <label>রুম</label>
            <div className="tiles two">
              <Tile on={visibility === "public"} onClick={() => setVisibility("public")} icon="🌐" title="পাবলিক" sub="Lobby-তে সবাই দেখবে · বানানো ফ্রি" />
              <Tile on={visibility === "private"} onClick={() => setVisibility("private")} icon="🔒" title="প্রাইভেট"
                sub={walletOn ? `শুধু কোড দিয়ে · ${bn(ROOM_FEE)} coin` : "শুধু কোড দিয়ে ঢোকা যাবে"} />
            </div>
            <label>Entry fee</label>
            <div className="chips fees">
              {ENTRY_FEES.map((f) => (
                <button key={f} className={`chip-btn ${entryFee === f ? "on" : ""}`} disabled={f > 0 && (!walletOn || coins === null)}
                  onClick={() => setEntryFee(f)}>{f === 0 ? "ফ্রি" : `🪙 ${bn(f)}`}</button>
              ))}
            </div>
            {entryFee > 0 && <p className="small muted">{prizeText(entryFee, settings)} · coin-এর খেলায় bot থাকবে না</p>}
            {walletOn && coins === null && <p className="small muted">Coin-এর খেলা আর প্রাইভেট রুমের জন্য লগইন করুন</p>}
            <button className="btn primary big" disabled={visibility === "private" && walletOn && coins === null}
              onClick={() => send({ type: "createRoom", settings, visibility, entryFee })}>
              রুম তৈরি করুন{visibility === "private" && walletOn ? ` · 🪙 ${bn(ROOM_FEE)}` : ""}
            </button>
            <button className="link" onClick={() => setShowNew(false)}>বাতিল</button>
          </div>
        )}
      </section>

      <section className="glass-card">
        <h2>🌐 খোলা রুম</h2>
        {publicRooms.length === 0 ? <p className="muted small">এখন কোনো খোলা রুম নেই। নিজে একটা বানান!</p> : (
          <div className="room-list">
            {publicRooms.map((r) => (
              <div key={r.code} className="room-row">
                <div className="room-info">
                  <b>{r.host}-এর রুম</b>
                  <span className="small muted">
                    {r.settings.mode === "team" ? "জোড়ায়" : "একক"} · {r.settings.rules === "family" ? "পারিবারিক" : "সাধারণ"} · {bn(r.players)}/{bn(r.settings.seats)} জন
                  </span>
                </div>
                <span className={`fee ${r.entryFee ? "" : "free"}`}>{r.entryFee ? `🪙 ${bn(r.entryFee)}` : "ফ্রি"}</span>
                <button className="btn glass small-btn" disabled={r.playing || r.players >= r.settings.seats}
                  onClick={() => send({ type: "joinRoom", code: r.code })}>{r.playing ? "চলছে" : r.players >= r.settings.seats ? "ভর্তি" : "ঢুকুন"}</button>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="glass-card">
        <h2>অনলাইন ({online.length})</h2>
        <ul>{online.map((p) => <li key={p.id}>{p.name}{p.guest && <span className="muted"> (guest)</span>}</li>)}</ul>
      </section>
      <section className="glass-card">
        <h2>চ্যাট</h2>
        <div className="chat">
          {chat.map((m) => <p key={m.at + m.from}><b>{m.from}:</b> {m.text}</p>)}
        </div>
        <form onSubmit={(e) => { e.preventDefault(); if (text.trim()) { send({ type: "chat", text }); setText(""); } }}>
          <input value={text} onChange={(e) => setText(e.target.value)} maxLength={200} placeholder="কিছু লিখুন" />
          <button>পাঠান</button>
        </form>
      </section>
    </main>
  );
}
