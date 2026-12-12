import { useEffect, useRef, useState } from "react";
import type { LudoSettings, Player, RoomView, ServerMessage } from "@game/shared";
import { connect, type Status } from "../connection";
import { currentToken } from "../supabase";
import { Room } from "../game/Room";

type Chat = { from: string; text: string; at: number };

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
  const conn = useRef<ReturnType<typeof connect> | null>(null);

  useEffect(() => {
    const onMessage = (m: ServerMessage) => {
      if (m.type === "welcome") { setMe(m.you); setOnline(m.online); setError(null); }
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
        <Room room={room} me={me.id} send={send} />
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
    <main className="card">
      <header>
        <button className="link" onClick={onLeave}>←</button>
        <h1>Lobby</h1>
        {statusBadge}
        {ping !== null && <span className="muted">{ping} ms</span>}
      </header>
      {error && <p className="error">{error}</p>}

      <section>
        <h2>🎲 লুডো</h2>
        {!showNew ? (
          <div className="stack">
            <button className="big" onClick={() => setShowNew(true)}>নতুন গেম বানান</button>
            <form onSubmit={(e) => { e.preventDefault(); if (code.trim().length === 4) send({ type: "joinRoom", code: code.trim().toUpperCase() }); }}>
              <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} maxLength={4} placeholder="রুম কোড (৪ অক্ষর)" />
              <button>কোড দিয়ে ঢুকুন</button>
            </form>
          </div>
        ) : (
          <div className="stack">
            <label>খেলার ধরন</label>
            <div className="tabs">
              <button className={settings.mode === "single" ? "on" : ""} onClick={() => set({ mode: "single" })}>একক</button>
              <button className={settings.mode === "team" ? "on" : ""} onClick={() => set({ mode: "team" })}>জোড়ায় (২ বনাম ২)</button>
            </div>
            {settings.mode === "single" && (
              <>
                <label>কতজন খেলবে</label>
                <div className="tabs">
                  {([2, 3, 4] as const).map((n) => <button key={n} className={settings.seats === n ? "on" : ""} onClick={() => set({ seats: n })}>{n} জন</button>)}
                </div>
              </>
            )}
            <label>নিয়ম</label>
            <div className="tabs">
              <button className={settings.rules === "standard" ? "on" : ""} onClick={() => set({ rules: "standard" })}>Standard</button>
              <button className={settings.rules === "family" ? "on" : ""} onClick={() => set({ rules: "family", pieces: 6 })}>Family</button>
            </div>
            {settings.rules === "family" && (
              <>
                <label>প্রত্যেকের গুটি</label>
                <div className="tabs">
                  {([6, 4] as const).map((n) => <button key={n} className={settings.pieces === n ? "on" : ""} onClick={() => set({ pieces: n })}>{n}টা</button>)}
                </div>
              </>
            )}
            <button className="big" onClick={() => send({ type: "createRoom", settings })}>রুম তৈরি করুন</button>
            <button className="link" onClick={() => setShowNew(false)}>বাতিল</button>
          </div>
        )}
      </section>

      <section>
        <h2>অনলাইন ({online.length})</h2>
        <ul>{online.map((p) => <li key={p.id}>{p.name}{p.guest && <span className="muted"> (guest)</span>}</li>)}</ul>
      </section>
      <section>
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
