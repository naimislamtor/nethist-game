import { useEffect, useRef, useState } from "react";
import type { Player, ServerMessage } from "@game/shared";
import { connect, type Status } from "./connection";

type Chat = { from: string; text: string; at: number };

export function App() {
  const [name, setName] = useState("");
  const [joined, setJoined] = useState<string | null>(null);
  const [status, setStatus] = useState<Status>("offline");
  const [online, setOnline] = useState<Player[]>([]);
  const [chat, setChat] = useState<Chat[]>([]);
  const [ping, setPing] = useState<number | null>(null);
  const [text, setText] = useState("");
  const conn = useRef<ReturnType<typeof connect> | null>(null);

  useEffect(() => {
    if (!joined) return;
    const onMessage = (m: ServerMessage) => {
      if (m.type === "welcome" || m.type === "presence") setOnline(m.online);
      if (m.type === "chat") setChat((c) => [...c.slice(-49), { from: m.from.name, text: m.text, at: m.at }]);
      if (m.type === "pong") setPing(Date.now() - m.t);
    };
    const c = connect(joined, onMessage, setStatus);
    conn.current = c;
    const t = setInterval(() => c.send({ type: "ping", t: Date.now() }), 5000);
    return () => { clearInterval(t); c.close(); };
  }, [joined]);

  if (!joined) {
    return (
      <main className="card">
        <h1>Game App</h1>
        <p>আপনার নাম লিখে lobby-তে ঢুকুন</p>
        <form onSubmit={(e) => { e.preventDefault(); if (name.trim()) setJoined(name.trim()); }}>
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={24} placeholder="নাম" autoFocus />
          <button>ঢুকুন</button>
        </form>
      </main>
    );
  }

  return (
    <main className="card">
      <header>
        <h1>Lobby</h1>
        <span className={`dot ${status}`}>{status === "online" ? "সংযুক্ত" : status === "connecting" ? "সংযোগ হচ্ছে…" : "বিচ্ছিন্ন"}</span>
        {ping !== null && <span className="muted">{ping} ms</span>}
      </header>
      <section>
        <h2>অনলাইন ({online.length})</h2>
        <ul>{online.map((p) => <li key={p.id}>{p.name}</li>)}</ul>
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
