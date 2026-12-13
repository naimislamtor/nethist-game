// A ষোলো গুটি game: board, clocks, draw / resign, emoji and chat.
import { useEffect, useRef, useState } from "react";
import { CHESS_EMOJIS, SHOLO_LINES, SHOLO_POINTS, SHOLO_QUIET_LIMIT, type ClientMessage, type Friend, type SholoSide, type SholoView } from "@game/shared";
import { Avatar } from "../tabs/Avatar";
import { bn } from "../bn";

const REASON: Record<string, string> = {
  captured: "সব গুটি খাওয়া হয়ে গেছে", blocked: "আর কোনো চাল নেই", resign: "হার মেনেছে", timeout: "সময় শেষ",
  agreement: "দুজনের সম্মতিতে ড্র", quiet: `${bn(SHOLO_QUIET_LIMIT)} চাল কেউ কিছু খায়নি (ড্র)`, left: "খেলা ছেড়ে চলে গেছে",
};
const fmt = (ms: number) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return bn(`${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`);
};
const other = (s: SholoSide): SholoSide => (s === "a" ? "b" : "a");
type Emoji = { from: string; emoji: string; at: number } | null;
type Props = { room: SholoView; me: string; send: (m: ClientMessage) => void; friends: Friend[]; emoji: Emoji };

export function SholoRoom({ room, me, send, friends, emoji }: Props) {
  const mySide: SholoSide = room.players[1]?.id === me ? "b" : "a";
  const opp = other(mySide);
  const [sel, setSel] = useState<number | null>(null);
  const [confirmResign, setConfirmResign] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [seenChat, setSeenChat] = useState(room.chat.length);
  const [invited, setInvited] = useState<Set<string>>(new Set());
  const [copied, setCopied] = useState(false);
  const [, tick] = useState(0);
  const got = useRef(Date.now());
  useEffect(() => { got.current = Date.now(); setSel(room.chain); }, [room]);
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 200); return () => clearInterval(t); }, []);
  useEffect(() => { if (chatOpen) setSeenChat(room.chat.length); }, [chatOpen, room.chat.length]);

  const left = (s: SholoSide) => room.clock[s] - (room.clock.running === s ? room.clock.elapsed + (Date.now() - got.current) : 0);
  const myTurn = room.status === "playing" && room.turn === mySide;
  const targets = new Set(sel !== null ? room.legal[sel] ?? [] : []);
  const count = (s: SholoSide) => [...room.board].filter((c) => c === s).length;

  // my pieces at the bottom: side b sees the board turned around
  const flip = mySide === "b";
  const pos = (i: number) => {
    const p = SHOLO_POINTS[i];
    return flip ? { x: 4 - p.x, y: 8 - p.y } : p;
  };
  const S = 40, PAD = 22; // pixels per step, margin
  const X = (i: number) => PAD + pos(i).x * S * 1.5;
  const Y = (i: number) => PAD + pos(i).y * S;

  const tap = (i: number) => {
    if (!myTurn) return;
    if (sel !== null && targets.has(i)) { send({ type: "sholoMove", from: sel, to: i }); return; }
    if (room.chain !== null) return; // in the middle of jumps: only that piece
    setSel(room.legal[i] ? i : null);
  };

  const bar = (s: SholoSide) => {
    const p = room.players[s === "a" ? 0 : 1];
    const ms = left(s);
    const lost = 16 - count(s);
    const showEmoji = emoji && emoji.from === p?.id && Date.now() - emoji.at < 2500;
    return (
      <div className={`chess-bar ${room.status === "playing" && room.turn === s ? "active" : ""}`}>
        <div className="chess-who">
          {p ? <Avatar id={p.id} name={p.name} size={40} online={p.connected} /> : <span className="av empty-av">?</span>}
          <span className="person-info">
            <b><i className={`sholo-dot side-${s}`} /> {p ? (p.id === me ? "আপনি" : p.name) : "অপেক্ষা…"}</b>
            <span className="small muted">{bn(count(s))}টা গুটি{lost > 0 ? ` · ${bn(lost)}টা খোয়া গেছে` : ""}</span>
          </span>
          {showEmoji && <span className="emoji-pop" key={emoji.at}>{emoji.emoji}</span>}
        </div>
        <span className={`chess-clock ${ms < 30_000 && room.status === "playing" ? "low" : ""} ${room.clock.running === s ? "run" : ""}`}>{fmt(ms)}</span>
      </div>
    );
  };

  const result = room.result;
  const resultText = result ? (result.winner === null ? "ড্র হয়েছে 🤝" : result.winner === mySide ? "আপনি জিতেছেন! 🏆" : "আপনি হেরেছেন") : "";
  const unread = room.chat.length - seenChat;
  const onlineFriends = friends.filter((f) => f.status === "friend" && f.online && !room.players.some((p) => p?.id === f.id));
  const last = room.lastMove;

  return (
    <div className="chess-screen">
      <div className="chess-top">
        <button className="icon-btn" onClick={() => {
          if (room.status === "playing" && !confirm("খেলা ছেড়ে গেলে আপনি হেরে যাবেন। বের হবেন?")) return;
          send({ type: "sholoLeave" });
        }} aria-label="বের হন">←</button>
        <b>⚫ ষোলো গুটি</b>
        <button className="icon-btn chat-btn" onClick={() => { setChatOpen((o) => !o); setEmojiOpen(false); }} aria-label="চ্যাট">
          💬{unread > 0 && !chatOpen && <span className="badge">{bn(unread)}</span>}
        </button>
      </div>

      {room.status === "waiting" && (
        <div className="chess-wait">
          <div className="ticket" onClick={() => { void navigator.clipboard?.writeText(room.code); setCopied(true); }}>
            <span className="muted small">{room.visibility === "public" ? "🌐 সবার জন্য খোলা" : "🔒 প্রাইভেট"} · রুম কোড · চাপলে কপি হবে</span>
            <span className="code">{room.code}</span>
            <span className="small">{copied ? "✓ কপি হয়েছে" : "প্রতিপক্ষের অপেক্ষা… বন্ধুকে কোডটা পাঠান"}</span>
          </div>
          {onlineFriends.length > 0 && (
            <div className="stack invite-list">
              <b className="small">অনলাইন বন্ধুদের ডাকুন</b>
              {onlineFriends.map((f) => (
                <div key={f.id} className="person-row">
                  <Avatar id={f.id} name={f.name} size={36} online />
                  <span className="person-info"><b>{f.name}</b></span>
                  <button className="btn primary small-btn" disabled={invited.has(f.id)}
                    onClick={() => { send({ type: "invite", to: f.id }); setInvited((s) => new Set(s).add(f.id)); }}>
                    {invited.has(f.id) ? "ডাকা হয়েছে ✓" : "ডাকুন"}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {bar(opp)}
      <div className="sholo-board">
        <svg viewBox={`0 0 ${PAD * 2 + 4 * S * 1.5} ${PAD * 2 + 8 * S}`}>
          {SHOLO_LINES.map((l, k) => (
            <polyline key={k} points={l.map((i) => `${X(i)},${Y(i)}`).join(" ")} className="sholo-line" />
          ))}
          {last && <line x1={X(last.from)} y1={Y(last.from)} x2={X(last.to)} y2={Y(last.to)} className="sholo-last" />}
          {SHOLO_POINTS.map((_, i) => {
            const c = room.board[i];
            const mine = c === mySide;
            const movable = myTurn && !!room.legal[i];
            return (
              <g key={i} onClick={() => tap(i)} className={`sholo-pt ${movable ? "movable" : ""}`}>
                <circle cx={X(i)} cy={Y(i)} r={17} className="hit" />
                {c === "." && <circle cx={X(i)} cy={Y(i)} r={4} className="sholo-empty" />}
                {last?.capture === i && c === "." && <circle cx={X(i)} cy={Y(i)} r={11} className="sholo-taken" />}
                {c !== "." && (
                  <circle cx={X(i)} cy={Y(i)} r={14} className={`sholo-piece side-${c} ${sel === i ? "sel" : ""} ${movable && sel === null && mine ? "can" : ""}`} />
                )}
                {targets.has(i) && <circle cx={X(i)} cy={Y(i)} r={8} className="sholo-target" />}
              </g>
            );
          })}
        </svg>
      </div>
      {bar(mySide)}

      {room.status === "playing" && (
        <>
          {myTurn && room.chain !== null && (
            <div className="draw-offer chain-note">
              🔥 আরো খেতে পারেন! সবুজ ঘরে লাফ দিন
              <button className="btn glass small-btn" onClick={() => send({ type: "sholoEndTurn" })}>পালা শেষ</button>
            </div>
          )}
          {room.drawOffer === opp && (
            <div className="draw-offer">
              🤝 প্রতিপক্ষ ড্র চাইছে
              <button className="btn primary small-btn" onClick={() => send({ type: "sholoDraw", action: "accept" })}>মেনে নিন</button>
              <button className="btn glass small-btn" onClick={() => send({ type: "sholoDraw", action: "decline" })}>না</button>
            </div>
          )}
          <div className="chess-actions">
            <button className="btn glass" disabled={room.drawOffer === mySide} onClick={() => send({ type: "sholoDraw", action: "offer" })}>
              {room.drawOffer === mySide ? "ড্র প্রস্তাব পাঠানো হয়েছে" : "½ ড্র প্রস্তাব"}
            </button>
            {confirmResign
              ? <button className="btn danger" onClick={() => { send({ type: "sholoResign" }); setConfirmResign(false); }}>নিশ্চিত? হার মানুন</button>
              : <button className="btn glass" onClick={() => { setConfirmResign(true); setTimeout(() => setConfirmResign(false), 4000); }}>🏳 হার মানুন</button>}
            <button className="btn glass emoji-btn" onClick={() => { setEmojiOpen((o) => !o); setChatOpen(false); }} aria-label="ইমোজি">😊</button>
          </div>
        </>
      )}

      {emojiOpen && (
        <div className="emoji-bar">
          {CHESS_EMOJIS.map((e) => <button key={e} onClick={() => { send({ type: "sholoEmoji", emoji: e }); setEmojiOpen(false); }}>{e}</button>)}
        </div>
      )}

      {chatOpen && <SholoChat room={room} me={me} send={send} onClose={() => setChatOpen(false)} />}

      {room.status === "over" && result && (
        <div className="chess-result glass-card">
          <h2>{resultText}</h2>
          <span className="muted">{REASON[result.reason]}</span>
          <div className="row-btns">
            <button className="btn primary" disabled={room.rematch.includes(me) || room.players.some((p) => !p)} onClick={() => send({ type: "sholoRematch" })}>
              {room.players.some((p) => !p) ? "প্রতিপক্ষ চলে গেছে" : room.rematch.includes(me) ? "অপেক্ষা…" : room.rematch.length ? "আবার খেলুন (উনি রাজি)" : "আবার খেলুন"}
            </button>
            <button className="btn glass emoji-btn" onClick={() => { setEmojiOpen((o) => !o); setChatOpen(false); }} aria-label="ইমোজি">😊</button>
            <button className="btn glass" onClick={() => send({ type: "sholoLeave" })}>বের হন</button>
          </div>
        </div>
      )}
    </div>
  );
}

function SholoChat({ room, me, send, onClose }: { room: SholoView; me: string; send: (m: ClientMessage) => void; onClose: () => void }) {
  const [text, setText] = useState("");
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [room.chat.length]);
  return (
    <div className="chess-chat glass-card">
      <div className="chess-chat-head"><b>খেলার চ্যাট</b><button className="icon-btn small-x" onClick={onClose} aria-label="বন্ধ">✕</button></div>
      <div className="chess-chat-lines">
        {room.chat.length === 0 && <span className="muted small">এখনো কোনো মেসেজ নেই</span>}
        {room.chat.map((c, i) => (
          <div key={i} className={`cline ${c.from === me ? "mine" : ""}`}><b>{c.from === me ? "আপনি" : c.name}:</b> {c.text}</div>
        ))}
        <div ref={end} />
      </div>
      <form className="composer" onSubmit={(e) => { e.preventDefault(); if (text.trim()) { send({ type: "sholoChat", text: text.trim() }); setText(""); } }}>
        <input value={text} onChange={(e) => setText(e.target.value)} maxLength={200} placeholder="লিখুন…" />
        <button className="send" disabled={!text.trim()}>➤</button>
      </form>
    </div>
  );
}
