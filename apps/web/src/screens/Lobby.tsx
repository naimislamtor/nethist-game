import { useEffect, useRef, useState } from "react";
import type { Player, ServerMessage } from "@game/shared";
import { connect, type Status } from "../connection";
import { currentToken } from "../supabase";

type Chat = { from: string; text: string; at: number };

export function Lobby({ name, loggedIn, onLeave }: { name: string; loggedIn: boolean; onLeave: () => void }) {
  const [status, setStatus] = useState<Status>("offline");
  const [online, setOnline] = useState<Player[]>([]);
  const [chat, setChat] = useState<Chat[]>([]);
  const [ping, setPing] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [text, setText] = useState("");
  const conn = useRef<ReturnType<typeof connect> | null>(null);

  useEffect(() => {
    const onMessage = (m: ServerMessage) => {
      if (m.type === "welcome" || m.type === "presence") { setOnline(m.online); setError(null); }
      if (m.type === "chat") setChat((c) => [...c.slice(-49), { from: m.from.name, text: m.text, at: m.at }]);
      if (m.type === "pong") setPing(Date.now() - m.t);
      if (m.type === "error") setError(m.message);
    };
    const c = connect(name, () => (loggedIn ? currentToken() : Promise.resolve(undefined)), onMessage, setStatus);
    conn.current = c;
    const t = setInterval(() => c.send({ type: "ping", t: Date.now() }), 5000);
    return () => { clearInterval(t); c.close(); };
  }, [name, loggedIn]);

  return (
    <main className="card">
      <header>
        <button className="link" onClick={onLeave}>←</button>
        <h1>Lobby</h1>
        <span className={`dot ${status}`}>{status === "online" ? "সংযুক্ত" : status === "connecting" ? "সংযোগ হচ্ছে…" : "বিচ্ছিন্ন"}</span>
        {ping !== null && <span className="muted">{ping} ms</span>}
      </header>
      {error && <p className="error">{error}</p>}
      <section>
        <h2>অনলাইন ({online.length})</h2>
        <ul>{online.map((p) => <li key={p.id}>{p.name}{p.guest && <span className="muted"> (guest)</span>}</li>)}</ul>
      </section>
      <section>
        <h2>চ্যাট</h2>
        <div className="chat">
          {chat.map((m) => <p key={m.at + m.from}><b>{m.from}:</b> {m.text}</p>)}
        </div>
        <form onSubmit={(e) => { e.preventDefault(); if (text.trim()) { conn.current?.send({ type: "chat", text }); setText(""); } }}>
          <input value={text} onChange={(e) => setText(e.target.value)} maxLength={200} placeholder="কিছু লিখুন" />
          <button>পাঠান</button>
        </form>
      </section>
    </main>
  );
}
