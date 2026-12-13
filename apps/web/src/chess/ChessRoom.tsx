// A chess game: board, both clocks, draw / resign, emoji reactions and chat.
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { CHESS_EMOJIS, type ChessColor, type ChessView, type ClientMessage, type Friend } from "@game/shared";
import { Avatar } from "../tabs/Avatar";
import { bn } from "../bn";
import { InviteSheet } from "../game/InviteSheet";
import { CONFETTI, sfx } from "../game/sfx";

const FILES = "abcdefgh";
// filled glyphs for both sides (coloured with CSS); ︎ keeps the pawn from turning into an emoji
const GLYPH: Record<string, string> = { k: "♚", q: "♛", r: "♜", b: "♝", n: "♞", p: "♟︎" };
const PROMO = ["q", "r", "b", "n"] as const;
const REASON: Record<string, string> = {
  checkmate: "চেকমেট", resign: "হার মেনেছে", timeout: "সময় শেষ", stalemate: "স্টেলমেট (ড্র)", agreement: "দুজনের সম্মতিতে ড্র",
  repetition: "একই অবস্থান ৩ বার (ড্র)", fifty: "৫০ চালের নিয়ম (ড্র)", material: "মাত দেওয়ার মতো গুটি নেই (ড্র)",
  timeout_material: "সময় শেষ, কিন্তু মাত দেওয়ার গুটি নেই (ড্র)", left: "খেলা ছেড়ে চলে গেছে",
};
const VALUE: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
const START: Record<string, number> = { p: 8, n: 2, b: 2, r: 2, q: 1 };

/** FEN board -> map of square -> "wp", "bk" … */
function parseFen(fen: string) {
  const out = new Map<string, string>();
  fen.split(" ")[0].split("/").forEach((row, r) => {
    let f = 0;
    for (const ch of row) {
      if (/\d/.test(ch)) { f += Number(ch); continue; }
      const color = ch === ch.toUpperCase() ? "w" : "b";
      out.set(`${FILES[f]}${8 - r}`, color + ch.toLowerCase());
      f++;
    }
  });
  return out;
}

const fmt = (ms: number) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return bn(`${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`);
};

type Props = { room: ChessView; me: string; send: (m: ClientMessage) => void; friends: Friend[]; emoji: { from: string; emoji: string; at: number } | null };

export function ChessRoom({ room, me, send, friends, emoji }: Props) {
  const myColor: ChessColor = room.players[1]?.id === me ? "b" : "w";
  const opp: ChessColor = myColor === "w" ? "b" : "w";
  const board = useMemo(() => parseFen(room.fen), [room.fen]);
  const [sel, setSel] = useState<string | null>(null);
  const [promo, setPromo] = useState<{ from: string; to: string } | null>(null);
  const [confirmResign, setConfirmResign] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [seenChat, setSeenChat] = useState(room.chat.length);
  const [invited, setInvited] = useState<Set<string>>(new Set());
  const [inviteOpen, setInviteOpen] = useState(false);
  const [ghost, setGhost] = useState<{ sq: string; piece: string; key: number } | null>(null);
  const prev = useRef({ fen: room.fen, board, result: room.result });
  useEffect(() => {
    const p = prev.current;
    if (p.fen !== room.fen && room.lastMove) {
      const lm = room.lastMove;
      const moved = board.get(lm.to);
      let cap = p.board.get(lm.to);
      if (!cap && moved?.[1] === "p" && lm.from[0] !== lm.to[0]) cap = (moved[0] === "w" ? "b" : "w") + "p"; // en passant
      if (cap && cap[0] !== moved?.[0]) { setGhost({ sq: lm.to, piece: cap, key: room.moves.length }); sfx.capture(); }
      else sfx.move();
    }
    if (!p.result && room.result && room.result.winner === myColor) sfx.win();
    prev.current = { fen: room.fen, board, result: room.result };
  }, [room.fen, room.result]); // eslint-disable-line react-hooks/exhaustive-deps
  const [copied, setCopied] = useState(false);
  const [, tick] = useState(0);
  const got = useRef(Date.now());
  useEffect(() => { got.current = Date.now(); setSel(null); setPromo(null); }, [room]);
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 200); return () => clearInterval(t); }, []);
  useEffect(() => { if (chatOpen) setSeenChat(room.chat.length); }, [chatOpen, room.chat.length]);

  const left = (c: ChessColor) => room.clock[c] - (room.clock.running === c ? room.clock.elapsed + (Date.now() - got.current) : 0);
  const myTurn = room.status === "playing" && room.turn === myColor;
  const ranks = myColor === "w" ? [8, 7, 6, 5, 4, 3, 2, 1] : [1, 2, 3, 4, 5, 6, 7, 8];
  const files = myColor === "w" ? FILES.split("") : FILES.split("").reverse();
  const targets = new Set(sel ? room.legal[sel] ?? [] : []);
  // where the last moved piece(s) came from, in squares on screen (for the slide animation)
  const arrive = new Map<string, [number, number]>();
  if (room.lastMove) {
    const at = (sq: string) => [files.indexOf(sq[0]), ranks.indexOf(Number(sq[1]))];
    const add = (from: string, to: string) => { const [fc, fr] = at(from), [tc, tr] = at(to); arrive.set(to, [fc - tc, fr - tr]); };
    add(room.lastMove.from, room.lastMove.to);
    const san = room.moves.at(-1) ?? "", r = room.lastMove.from[1];
    if (san.startsWith("O-O-O")) add(`a${r}`, `d${r}`); else if (san.startsWith("O-O")) add(`h${r}`, `f${r}`);
  }
  const kingSq = room.inCheck ? [...board].find(([, v]) => v === room.turn + "k")?.[0] : null;

  // material: what each side has captured
  const captured = (c: ChessColor) => {
    const count: Record<string, number> = { p: 0, n: 0, b: 0, r: 0, q: 0 };
    for (const v of board.values()) if (v[0] !== c && v[1] !== "k") count[v[1]]++;
    return Object.entries(START).flatMap(([t, n]) => Array(Math.max(0, n - count[t])).fill(t)) as string[];
  };
  const score = (c: ChessColor) => captured(c).reduce((n, t) => n + VALUE[t], 0);

  const tap = (sq: string) => {
    if (!myTurn) return;
    if (sel && targets.has(sq)) {
      const piece = board.get(sel);
      if (piece?.[1] === "p" && (sq[1] === "8" || sq[1] === "1")) return setPromo({ from: sel, to: sq });
      send({ type: "chessMove", from: sel, to: sq });
      setSel(null);
      return;
    }
    setSel(room.legal[sq] ? sq : null);
  };

  const bar = (c: ChessColor) => (
    <PlayerBar room={room} c={c} me={me} ms={left(c)} caps={captured(c)} diff={score(c) - score(c === "w" ? "b" : "w")} emoji={emoji} />
  );

  const result = room.result;
  const resultText = result
    ? result.winner === null ? "ড্র হয়েছে 🤝" : result.winner === myColor ? "আপনি জিতেছেন! 🏆" : "আপনি হেরেছেন"
    : "";
  const unread = room.chat.length - seenChat;

  return (
    <div className="chess-screen">
      <div className="chess-top">
        <button className="icon-btn" onClick={() => {
          if (room.status === "playing" && !confirm("খেলা ছেড়ে গেলে আপনি হেরে যাবেন। বের হবেন?")) return;
          send({ type: "chessLeave" });
        }} aria-label="বের হন">←</button>
        <b>♞ দাবা</b>
        {room.status === "playing"
          ? <span className={`turn-chip ${myTurn ? "mine" : ""}`}>{myTurn ? "⚡ আপনার চাল" : "⏳ প্রতিপক্ষের চাল"}</span>
          : <span className="small muted">⏱ ৫+৫</span>}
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
          <button className="invite-big" onClick={() => setInviteOpen(true)}>➕ বন্ধুকে ডাকুন</button>
        </div>
      )}

      {bar(opp)}
      <div className="chess-board-wrap">
        <div className="chess-board">
          {ranks.map((r) => files.map((f) => {
            const sq = `${f}${r}`;
            const piece = board.get(sq);
            const dark = (FILES.indexOf(f) + r) % 2 === 1; // a1 is dark
            const last = room.lastMove && (room.lastMove.from === sq || room.lastMove.to === sq);
            const slide = arrive.get(sq);
            return (
              <button key={sq} className={`sq ${dark ? "dark" : "light"} ${last ? "last" : ""} ${sel === sq ? "sel" : ""} ${kingSq === sq ? "check" : ""}`}
                onClick={() => tap(sq)} aria-label={sq}>
                {ghost?.sq === sq && <span key={`g${ghost.key}`} className={`pc ghost ${ghost.piece[0] === "w" ? "pw" : "pb"}`}>{GLYPH[ghost.piece[1]]}</span>}
                {piece && (
                  <span key={slide ? `m${room.moves.length}` : "p"} className={`pc ${piece[0] === "w" ? "pw" : "pb"} ${slide ? "arrive" : ""}`}
                    style={slide ? ({ "--dx": slide[0], "--dy": slide[1] } as CSSProperties) : undefined}>{GLYPH[piece[1]]}</span>
                )}
                {targets.has(sq) && <i className={piece ? "hit" : "dot"} />}
                {f === files[0] && <em className="rank">{r}</em>}
                {r === ranks[7] && <em className="file">{f}</em>}
              </button>
            );
          }))}
        </div>
        {promo && (
          <div className="promo">
            <span>কোন গুটি নেবেন?</span>
            <div>
              {PROMO.map((t) => (
                <button key={t} className="promo-pick" onClick={() => { send({ type: "chessMove", ...promo, promotion: t }); setPromo(null); setSel(null); }}>
                  <span className={`pc ${myColor === "w" ? "pw" : "pb"}`}>{GLYPH[t]}</span>
                </button>
              ))}
            </div>
            <button className="link" onClick={() => setPromo(null)}>বাতিল</button>
          </div>
        )}
      </div>
      {bar(myColor)}

      {room.moves.length > 0 && (
        <div className="move-strip">
          {room.moves.map((m, i) => <span key={i}>{i % 2 === 0 && <b>{bn(i / 2 + 1)}.</b>}{m}</span>)}
        </div>
      )}

      {room.status === "playing" && (
        <>
          {room.drawOffer === opp && (
            <div className="draw-offer">
              🤝 প্রতিপক্ষ ড্র চাইছে
              <button className="btn primary small-btn" onClick={() => send({ type: "chessDraw", action: "accept" })}>মেনে নিন</button>
              <button className="btn glass small-btn" onClick={() => send({ type: "chessDraw", action: "decline" })}>না</button>
            </div>
          )}
          <div className="chess-actions">
            <button className="btn glass" disabled={room.drawOffer === myColor} onClick={() => send({ type: "chessDraw", action: "offer" })}>
              {room.drawOffer === myColor ? "ড্র প্রস্তাব পাঠানো হয়েছে" : "½ ড্র প্রস্তাব"}
            </button>
            {confirmResign
              ? <button className="btn danger" onClick={() => { send({ type: "chessResign" }); setConfirmResign(false); }}>নিশ্চিত? হার মানুন</button>
              : <button className="btn glass" onClick={() => { setConfirmResign(true); setTimeout(() => setConfirmResign(false), 4000); }}>🏳 হার মানুন</button>}
            <button className="btn glass emoji-btn" onClick={() => { setEmojiOpen((o) => !o); setChatOpen(false); }} aria-label="ইমোজি">😊</button>
          </div>
        </>
      )}

      {emojiOpen && (
        <div className="emoji-bar">
          {CHESS_EMOJIS.map((e) => <button key={e} onClick={() => { send({ type: "chessEmoji", emoji: e }); setEmojiOpen(false); }}>{e}</button>)}
        </div>
      )}

      {inviteOpen && (
        <InviteSheet friends={friends} game="♞ দাবা" busy={room.players.flatMap((p) => (p ? [p.id] : []))} invited={invited}
          onInvite={(id) => { send({ type: "invite", to: id }); setInvited((s) => new Set(s).add(id)); }} onClose={() => setInviteOpen(false)} />
      )}

      {chatOpen && <ChessChat room={room} me={me} send={send} onClose={() => setChatOpen(false)} />}

      {room.status === "over" && result && (
        <div className={`chess-result glass-card ${result.winner === myColor ? "won" : ""}`}>
          {result.winner === myColor && (
            <div className="confetti" aria-hidden>
              {CONFETTI.map((c, i) => <i key={i} style={{ left: `${c.left}%`, background: c.color, animationDelay: `${c.delay}s`, animationDuration: `${c.dur}s`, rotate: `${c.rot}deg` }} />)}
            </div>
          )}
          <h2>{resultText}</h2>
          <span className="muted">{REASON[result.reason]}</span>
          <div className="row-btns">
            <button className="btn primary" disabled={room.rematch.includes(me) || room.players.some((p) => !p)} onClick={() => send({ type: "chessRematch" })}>
              {room.players.some((p) => !p) ? "প্রতিপক্ষ চলে গেছে" : room.rematch.includes(me) ? "অপেক্ষা…" : room.rematch.length ? "আবার খেলুন (উনি রাজি)" : "আবার খেলুন"}
            </button>
            <button className="btn glass emoji-btn" onClick={() => { setEmojiOpen((o) => !o); setChatOpen(false); }} aria-label="ইমোজি">😊</button>
            <button className="btn glass" onClick={() => send({ type: "chessLeave" })}>বের হন</button>
          </div>
        </div>
      )}
    </div>
  );
}

function PlayerBar({ room, c, me, ms, caps, diff, emoji }: {
  room: ChessView; c: ChessColor; me: string; ms: number; caps: string[]; diff: number; emoji: Props["emoji"];
}) {
  const p = room.players[c === "w" ? 0 : 1];
  const showEmoji = emoji && emoji.from === p?.id && Date.now() - emoji.at < 2500;
  return (
    <div className={`chess-bar ${room.status === "playing" && room.turn === c ? "active" : ""}`}>
      <div className="chess-who">
        {p ? <Avatar id={p.id} name={p.name} size={40} online={p.connected} /> : <span className="av empty-av">?</span>}
        <span className="person-info">
          <b>{p ? (p.id === me ? "আপনি" : p.name) : "অপেক্ষা…"}</b>
          <span className="caps">{caps.map((t, i) => <i key={i} className={c === "w" ? "cap-b" : "cap-w"}>{GLYPH[t]}</i>)}{diff > 0 && <em> +{bn(diff)}</em>}</span>
        </span>
        {showEmoji && <span className="emoji-pop" key={emoji.at}>{emoji.emoji}</span>}
      </div>
      <span className={`chess-clock ${ms < 30_000 && room.status === "playing" ? "low" : ""} ${room.clock.running === c ? "run" : ""}`}>{fmt(ms)}</span>
    </div>
  );
}

function ChessChat({ room, me, send, onClose }: { room: ChessView; me: string; send: (m: ClientMessage) => void; onClose: () => void }) {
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
      <form className="composer" onSubmit={(e) => { e.preventDefault(); if (text.trim()) { send({ type: "chessChat", text: text.trim() }); setText(""); } }}>
        <input value={text} onChange={(e) => setText(e.target.value)} maxLength={200} placeholder="লিখুন…" />
        <button className="send" disabled={!text.trim()}>➤</button>
      </form>
    </div>
  );
}
