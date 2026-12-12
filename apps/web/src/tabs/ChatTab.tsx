// Chat: friend requests, find players, the chat list, and one-to-one chat.
import { useEffect, useRef, useState } from "react";
import type { ClientMessage, DirectMessage, Friend, Player } from "@game/shared";
import { Avatar } from "./Avatar";
import { bn } from "../bn";

export type LobbyLine = { from: string; text: string; at: number };

type Props = {
  me: Player | null;
  guest: boolean;
  friends: Friend[];
  results: { id: string; name: string; playerNo: number }[] | null;
  dms: Record<string, DirectMessage[]>;
  lobby: LobbyLine[];
  chatWith: string | null;
  onOpen: (id: string | null) => void;
  send: (m: ClientMessage) => void;
  clearResults: () => void;
};

const time = (t: number) => new Date(t).toLocaleTimeString("bn-BD", { hour: "numeric", minute: "2-digit" });

export function ChatTab(p: Props) {
  if (p.chatWith === "lobby") return <Conversation title="সবার চ্যাট" sub="যারা অনলাইনে আছে সবাই দেখবে" onBack={() => p.onOpen(null)}
    lines={p.lobby.map((l, i) => ({ key: i, mine: l.from === p.me?.name, who: l.from, text: l.text, at: l.at }))}
    onSend={(text) => p.send({ type: "chat", text })} />;
  if (p.chatWith) {
    const f = p.friends.find((x) => x.id === p.chatWith);
    return <Conversation title={f?.name ?? "চ্যাট"} sub={f?.online ? "● অনলাইনে" : "অফলাইন"} online={f?.online} onBack={() => p.onOpen(null)}
      lines={(p.dms[p.chatWith] ?? []).map((m) => ({ key: m.id, mine: m.from === p.me?.id, text: m.text, at: m.at }))}
      onSend={(text) => p.send({ type: "dmSend", to: p.chatWith!, text })} />;
  }
  return <ChatList {...p} />;
}

function ChatList({ guest, friends, results, onOpen, send, clearResults, lobby }: Props) {
  const [q, setQ] = useState("");
  const incoming = friends.filter((f) => f.status === "incoming");
  const outgoing = friends.filter((f) => f.status === "outgoing");
  const list = friends.filter((f) => f.status === "friend");
  const known = new Map(friends.map((f) => [f.id, f.status]));

  return (
    <div className="stack page">
      <h2 className="section-title">চ্যাট</h2>
      {guest ? (
        <div className="empty-card">বন্ধু বানাতে আর চ্যাট করতে লগইন করুন। তবে নিচের "সবার চ্যাট"-এ কথা বলতে পারবেন।</div>
      ) : (
        <form className="search" onSubmit={(e) => { e.preventDefault(); if (q.trim()) send({ type: "friendSearch", q: q.trim() }); }}>
          <input value={q} onChange={(e) => { setQ(e.target.value); if (!e.target.value) clearResults(); }} placeholder="🔍 নাম বা ID দিয়ে খুঁজুন" maxLength={40} />
          <button className="btn primary">খুঁজুন</button>
        </form>
      )}

      {results && (
        <div className="glass-card list-card">
          <b>খোঁজার ফল</b>
          {results.length === 0 && <span className="muted small">কাউকে পাওয়া যায়নি</span>}
          {results.map((r) => {
            const st = known.get(r.id);
            return (
              <div key={r.id} className="person-row">
                <Avatar name={r.name} size={40} />
                <span className="person-info"><b>{r.name}</b><span className="small muted">ID {r.playerNo}</span></span>
                {st === "friend" ? <span className="small muted">বন্ধু ✓</span>
                  : st === "outgoing" ? <span className="small muted">পাঠানো হয়েছে</span>
                  : <button className="btn primary small-btn" onClick={() => send({ type: "friendRequest", userId: r.id })}>{st === "incoming" ? "গ্রহণ" : "＋ বন্ধু"}</button>}
              </div>
            );
          })}
        </div>
      )}

      {incoming.length > 0 && (
        <div className="glass-card list-card">
          <b>🤝 বন্ধুত্বের অনুরোধ ({bn(incoming.length)})</b>
          {incoming.map((f) => (
            <div key={f.id} className="person-row">
              <Avatar name={f.name} size={40} online={f.online} />
              <span className="person-info"><b>{f.name}</b><span className="small muted">ID {f.playerNo}</span></span>
              <button className="btn primary small-btn" onClick={() => send({ type: "friendRespond", userId: f.id, accept: true })}>গ্রহণ</button>
              <button className="btn glass small-btn" onClick={() => send({ type: "friendRespond", userId: f.id, accept: false })}>না</button>
            </div>
          ))}
        </div>
      )}

      <div className="chat-list">
        <button className="chat-row" onClick={() => onOpen("lobby")}>
          <span className="av group">🌐</span>
          <span className="person-info"><b>সবার চ্যাট</b><span className="small muted ellipsis">{lobby.at(-1) ? `${lobby.at(-1)!.from}: ${lobby.at(-1)!.text}` : "অনলাইনে যারা আছে সবার সাথে"}</span></span>
        </button>
        {list.map((f) => (
          <button key={f.id} className="chat-row" onClick={() => onOpen(f.id)}>
            <Avatar name={f.name} size={46} online={f.online} />
            <span className="person-info">
              <b>{f.name}</b>
              <span className="small muted ellipsis">{f.last ? `${f.last.fromMe ? "আপনি: " : ""}${f.last.text}` : "হাই বলুন 👋"}</span>
            </span>
            {f.last && <span className="small muted">{time(f.last.at)}</span>}
          </button>
        ))}
        {!guest && list.length === 0 && <div className="empty-card">এখনো কোনো বন্ধু নেই। উপরে নাম বা ID দিয়ে খুঁজে বন্ধু বানান!</div>}
      </div>

      {outgoing.length > 0 && <p className="muted small">অপেক্ষায়: {outgoing.map((f) => f.name).join(", ")}</p>}
    </div>
  );
}

type Line = { key: number; mine: boolean; who?: string; text: string; at: number };

function Conversation({ title, sub, online, lines, onSend, onBack }: { title: string; sub: string; online?: boolean; lines: Line[]; onSend: (t: string) => void; onBack: () => void }) {
  const [text, setText] = useState("");
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [lines.length]);
  return (
    <div className="conversation">
      <div className="page-head">
        <button className="icon-btn" onClick={onBack} aria-label="ফিরে যান">←</button>
        <Avatar name={title} size={40} online={online} />
        <span className="person-info"><b>{title}</b><span className="small muted">{sub}</span></span>
      </div>
      <div className="bubbles">
        {lines.length === 0 && <p className="muted small center">এখনো কোনো মেসেজ নেই</p>}
        {lines.map((l) => (
          <div key={l.key} className={`bubble ${l.mine ? "mine" : ""}`}>
            {!l.mine && l.who && <b className="who">{l.who}</b>}
            <span>{l.text}</span>
            <i>{time(l.at)}</i>
          </div>
        ))}
        <div ref={end} />
      </div>
      <form className="composer" onSubmit={(e) => { e.preventDefault(); if (text.trim()) { onSend(text.trim()); setText(""); } }}>
        <input value={text} onChange={(e) => setText(e.target.value)} maxLength={500} placeholder="মেসেজ লিখুন…" />
        <button className="btn primary">➤</button>
      </form>
    </div>
  );
}
