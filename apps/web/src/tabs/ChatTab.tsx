// Messenger-style chat: friends online on top, then conversations; tap one to
// open a private chat with that friend. Find people / requests sit behind "+".
import { useEffect, useRef, useState } from "react";
import type { ClientMessage, DirectMessage, Friend, Player } from "@game/shared";
import { Avatar } from "./Avatar";
import { bn } from "../bn";

type Props = {
  me: Player | null;
  guest: boolean;
  friends: Friend[];
  results: { id: string; name: string; playerNo: number }[] | null;
  unread: Record<string, number>;
  onOpen: (id: string) => void;
  send: (m: ClientMessage) => void;
  clearResults: () => void;
};

function when(t: number) {
  const d = new Date(t), now = new Date();
  if (d.toDateString() === now.toDateString()) {
    const h = d.getHours(), m = d.getMinutes();
    return `${bn(h % 12 || 12)}:${bn(String(m).padStart(2, "0"))}`;
  }
  const days = Math.round((now.getTime() - t) / 86_400_000);
  return days <= 1 ? "গতকাল" : `${bn(days)} দিন`;
}

export function ChatList({ guest, friends, results, unread, onOpen, send, clearResults }: Props) {
  const [adding, setAdding] = useState(false);
  const [q, setQ] = useState("");
  const incoming = friends.filter((f) => f.status === "incoming");
  const outgoing = friends.filter((f) => f.status === "outgoing");
  const list = friends.filter((f) => f.status === "friend");
  const online = list.filter((f) => f.online);
  const known = new Map(friends.map((f) => [f.id, f.status]));

  if (guest) {
    return (
      <div className="stack page">
        <h2 className="section-title">চ্যাট</h2>
        <div className="empty-card big-empty"><span>💬</span>বন্ধুদের সাথে চ্যাট করতে লগইন করুন</div>
      </div>
    );
  }

  return (
    <div className="stack page messenger">
      <div className="chat-head">
        <h2 className="section-title">চ্যাট</h2>
        <button className={`round-btn ${adding ? "on" : ""}`} onClick={() => { setAdding((a) => !a); clearResults(); setQ(""); }} aria-label="বন্ধু যোগ করুন">
          {adding ? "✕" : "＋"}
          {!adding && incoming.length > 0 && <span className="badge">{bn(incoming.length)}</span>}
        </button>
      </div>

      {adding && (
        <div className="add-panel">
          <form className="search" onSubmit={(e) => { e.preventDefault(); if (q.trim()) send({ type: "friendSearch", q: q.trim() }); }}>
            <input value={q} autoFocus onChange={(e) => setQ(e.target.value)} placeholder="নাম বা ID লিখে খুঁজুন" maxLength={40} />
            <button className="btn primary">খুঁজুন</button>
          </form>
          {results?.length === 0 && <span className="muted small">কাউকে পাওয়া যায়নি</span>}
          {results?.map((r) => {
            const st = known.get(r.id);
            return (
              <div key={r.id} className="person-row">
                <Avatar name={r.name} size={42} />
                <span className="person-info"><b>{r.name}</b><span className="small muted">ID {r.playerNo}</span></span>
                {st === "friend" ? <span className="small muted">বন্ধু ✓</span>
                  : st === "outgoing" ? <span className="small muted">পাঠানো হয়েছে</span>
                  : <button className="btn primary small-btn" onClick={() => send({ type: "friendRequest", userId: r.id })}>{st === "incoming" ? "গ্রহণ" : "＋ বন্ধু"}</button>}
              </div>
            );
          })}
          {incoming.length > 0 && <b className="small">বন্ধুত্বের অনুরোধ</b>}
          {incoming.map((f) => (
            <div key={f.id} className="person-row">
              <Avatar name={f.name} size={42} online={f.online} />
              <span className="person-info"><b>{f.name}</b><span className="small muted">আপনার বন্ধু হতে চায়</span></span>
              <button className="btn primary small-btn" onClick={() => send({ type: "friendRespond", userId: f.id, accept: true })}>গ্রহণ</button>
              <button className="icon-btn small-x" onClick={() => send({ type: "friendRespond", userId: f.id, accept: false })} aria-label="না">✕</button>
            </div>
          ))}
          {outgoing.length > 0 && <span className="muted small">অপেক্ষায়: {outgoing.map((f) => f.name).join(", ")}</span>}
        </div>
      )}

      {!adding && incoming.length > 0 && (
        <button className="request-banner" onClick={() => setAdding(true)}>
          🤝 <b>{bn(incoming.length)}টা বন্ধুত্বের অনুরোধ</b> <span>দেখুন ›</span>
        </button>
      )}

      {online.length > 0 && (
        <div className="online-strip">
          {online.map((f) => (
            <button key={f.id} className="online-friend" onClick={() => onOpen(f.id)}>
              <Avatar name={f.name} size={56} online />
              <span>{f.name.split(" ")[0]}</span>
            </button>
          ))}
        </div>
      )}

      {list.length === 0 ? (
        <div className="empty-card big-empty">
          <span>👋</span>
          এখনো কোনো বন্ধু নেই
          <button className="btn primary" onClick={() => setAdding(true)}>＋ বন্ধু খুঁজুন</button>
        </div>
      ) : (
        <div className="convo-list">
          {list.map((f) => {
            const n = unread[f.id] ?? 0;
            return (
              <button key={f.id} className={`convo ${n ? "unread" : ""}`} onClick={() => onOpen(f.id)}>
                <Avatar name={f.name} size={54} online={f.online} />
                <span className="person-info">
                  <b>{f.name}</b>
                  <span className="ellipsis preview">{f.last ? `${f.last.fromMe ? "আপনি: " : ""}${f.last.text}` : "হাই বলুন 👋"}</span>
                </span>
                <span className="convo-meta">
                  {f.last && <span className="small muted">{when(f.last.at)}</span>}
                  {n > 0 && <span className="count">{bn(n)}</span>}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

/** A private chat with one friend, full screen. */
export function Conversation({ friend, me, messages, onSend, onBack }: { friend: Friend | undefined; me: string; messages: DirectMessage[]; onSend: (t: string) => void; onBack: () => void }) {
  const [text, setText] = useState("");
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [messages.length]);
  const name = friend?.name ?? "চ্যাট";
  return (
    <div className="conversation">
      <div className="convo-head">
        <button className="back" onClick={onBack} aria-label="ফিরে যান">‹</button>
        <Avatar name={name} size={42} online={friend?.online} />
        <span className="person-info"><b>{name}</b><span className={`small ${friend?.online ? "online-txt" : "muted"}`}>{friend?.online ? "অনলাইনে আছে" : "অফলাইন"}</span></span>
      </div>
      <div className="bubbles">
        {messages.length === 0 && (
          <div className="convo-start">
            <Avatar name={name} size={72} />
            <b>{name}</b>
            <span className="muted small">আপনারা এখন বন্ধু। হাই বলুন! 👋</span>
          </div>
        )}
        {messages.map((m, i) => {
          const mine = m.from === me;
          const prev = messages[i - 1], next = messages[i + 1];
          const first = !prev || prev.from !== m.from || m.at - prev.at > 300_000;
          const last = !next || next.from !== m.from || next.at - m.at > 300_000;
          return (
            <div key={m.id} className={`row ${mine ? "mine" : ""} ${first ? "first" : ""}`}>
              {!mine && <span className="row-av">{last && <Avatar name={name} size={28} />}</span>}
              <div className={`bubble ${mine ? "mine" : ""} ${first ? "first" : ""} ${last ? "last" : ""}`}>
                {m.text}
                {last && <i>{when(m.at)}</i>}
              </div>
            </div>
          );
        })}
        <div ref={end} />
      </div>
      <form className="composer" onSubmit={(e) => { e.preventDefault(); if (text.trim()) { onSend(text.trim()); setText(""); } }}>
        <input value={text} onChange={(e) => setText(e.target.value)} maxLength={500} placeholder="মেসেজ লিখুন…" />
        <button className="send" disabled={!text.trim()} aria-label="পাঠান">➤</button>
      </form>
    </div>
  );
}
