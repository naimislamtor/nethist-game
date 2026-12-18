// A Sholo Guti game: board, clocks, draw / resign, emoji and chat.
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { CHESS_EMOJIS, SHOLO_LINES, SHOLO_POINTS, SHOLO_QUIET_LIMIT, type ClientMessage, type Friend, type SholoSide, type SholoView } from "@game/shared";
import { Avatar } from "../tabs/Avatar";
import { bn } from "../bn";
import { InviteSheet } from "../game/InviteSheet";
import { WaitStage } from "../game/WaitStage";
import { CONFETTI, sfx } from "../game/sfx";
import { t } from "../i18n";

const REASON: Record<string, string> = {
  captured: t("All pieces captured"), blocked: t("No moves left"), resign: t("Resigned"), timeout: t("Out of time"),
  agreement: t("Draw by agreement"), quiet: t("{n} moves without a capture (draw)", { n: SHOLO_QUIET_LIMIT }), left: t("Left the game"),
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
  const [inviteOpen, setInviteOpen] = useState(false);
  const prev = useRef({ board: room.board, result: room.result });
  useEffect(() => {
    const p = prev.current;
    if (p.board !== room.board && room.lastMove && room.status !== "waiting") (room.lastMove.capture != null ? sfx.capture : sfx.move)();
    if (!p.result && room.result && room.result.winner === mySide) sfx.win();
    prev.current = { board: room.board, result: room.result };
  }, [room.board, room.result]); // eslint-disable-line react-hooks/exhaustive-deps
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
  const S = 40, PAD = 24; // pixels per step, margin
  const W = PAD * 2 + 4 * S * 1.5, H = PAD * 2 + 8 * S;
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
          {p ? <Avatar tap id={p.id} name={p.name} size={40} online={p.connected} /> : <span className="av empty-av">?</span>}
          <span className="person-info">
            <b><i className={`sholo-dot side-${s}`} /> {p ? (p.id === me ? t("You") : p.name) : t("Waiting…")}</b>
            <span className="small muted">{t("{n} pieces", { n: count(s) })}{lost > 0 ? ` · ${t("{n} lost", { n: lost })}` : ""}</span>
          </span>
          {showEmoji && <span className="emoji-pop" key={emoji.at}>{emoji.emoji}</span>}
        </div>
        <span className={`chess-clock ${ms < 30_000 && room.status === "playing" ? "low" : ""} ${room.clock.running === s ? "run" : ""}`}>{fmt(ms)}</span>
      </div>
    );
  };

  const result = room.result;
  const resultText = result ? (result.winner === null ? t("It's a draw 🤝") : result.winner === mySide ? t("You won! 🏆") : t("You lost")) : "";
  const unread = room.chat.length - seenChat;
  const last = room.lastMove;

  if (room.status === "waiting") {
    return (
      <>
        <WaitStage icon="⚫" game={t("Sholo Guti")} mode={`${room.visibility === "public" ? t("Open to all") : t("Private")} · ${t("10+5 · Free")}`}
          code={room.code} hostId={room.players.find((p) => p)?.id ?? null} me={me} seats={room.players.map((p) => p ?? null)} chat={room.chat} emoji={emoji}
          onChat={(text) => send({ type: "sholoChat", text })} onEmoji={(e) => send({ type: "sholoEmoji", emoji: e })}
          onLeave={() => send({ type: "sholoLeave" })} onInvite={() => setInviteOpen(true)}
          action={<div className="pill-note">{t("Waiting for an opponent…")}</div>} />
        {inviteOpen && (
          <InviteSheet friends={friends} game={`⚫ ${t("Sholo Guti")}`} busy={room.players.flatMap((p) => (p ? [p.id] : []))} invited={invited}
            onInvite={(id) => { send({ type: "invite", to: id }); setInvited((s) => new Set(s).add(id)); }} onClose={() => setInviteOpen(false)} />
        )}
      </>
    );
  }

  return (
    <div className="chess-screen">
      <div className="chess-top">
        <button className="icon-btn" onClick={() => {
          if (room.status === "playing" && !confirm(t("If you leave, you lose the game. Leave?"))) return;
          send({ type: "sholoLeave" });
        }} aria-label={t("Leave")}>←</button>
        <b>⚫ {t("Sholo Guti")}</b>
        {room.status === "playing" && (
          <span className={`turn-chip ${myTurn ? "mine" : ""}`}>{myTurn ? (room.chain !== null ? t("🔥 Keep jumping!") : t("⚡ Your turn")) : t("⏳ Opponent's turn")}</span>
        )}
        <button className="icon-btn chat-btn" onClick={() => { setChatOpen((o) => !o); setEmojiOpen(false); }} aria-label={t("Chat")}>
          💬{unread > 0 && !chatOpen && <span className="badge">{bn(unread)}</span>}
        </button>
      </div>


      {bar(opp)}
      <div className="sholo-board">
        <svg viewBox={`0 0 ${W} ${H}`}>
          <defs>
            <linearGradient id="sw" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="#f2d29b" /><stop offset=".5" stopColor="#dcae6c" /><stop offset="1" stopColor="#b98146" />
            </linearGradient>
            <filter id="sgrain" x="0" y="0" width="100%" height="100%">
              <feTurbulence type="fractalNoise" baseFrequency="0.012 0.32" numOctaves="3" seed="7" />
              <feColorMatrix values="0 0 0 0 .35  0 0 0 0 .18  0 0 0 0 .05  0 0 0 .55 0" />
            </filter>
            <radialGradient id="sma" cx=".35" cy=".3" r=".75">
              <stop offset="0" stopColor="#ff9b8f" /><stop offset=".45" stopColor="#e3262c" /><stop offset="1" stopColor="#6d0710" />
            </radialGradient>
            <radialGradient id="smb" cx=".35" cy=".3" r=".75">
              <stop offset="0" stopColor="#9aa3b5" /><stop offset=".4" stopColor="#2b3242" /><stop offset="1" stopColor="#05070c" />
            </radialGradient>
            <radialGradient id="sstud" cx=".35" cy=".3" r=".8">
              <stop offset="0" stopColor="#fff2c4" /><stop offset=".5" stopColor="#c8933c" /><stop offset="1" stopColor="#5a3a10" />
            </radialGradient>
          </defs>
          <rect x="0" y="0" width={W} height={H} rx="14" fill="url(#sw)" />
          <rect x="0" y="0" width={W} height={H} rx="14" filter="url(#sgrain)" opacity=".9" />
          {SHOLO_LINES.map((l, k) => {
            const pts = l.map((i) => `${X(i)},${Y(i)}`).join(" ");
            return (
              <g key={k}>
                <polyline points={pts} className="sholo-line hi" transform="translate(0 1.4)" />
                <polyline points={pts} className="sholo-line" />
              </g>
            );
          })}
          {last && <line x1={X(last.from)} y1={Y(last.from)} x2={X(last.to)} y2={Y(last.to)} className="sholo-last" />}
          {SHOLO_POINTS.map((_, i) => <circle key={i} cx={X(i)} cy={Y(i)} r={4.6} fill="url(#sstud)" className="sholo-stud" />)}
          {last?.capture != null && room.board[last.capture] === "." && (
            <g key={`gh${room.board}`} transform={`translate(${X(last.capture)} ${Y(last.capture)})`}>
              <g className="sholo-ghost"><Marble side={room.board[last.to] === "a" ? "b" : "a"} /></g>
            </g>
          )}
          {SHOLO_POINTS.map((_, i) => {
            const c = room.board[i];
            const mine = c === mySide;
            const movable = myTurn && !!room.legal[i];
            const arriving = last?.to === i && c !== ".";
            const dx = arriving ? X(last.from) - X(i) : 0, dy = arriving ? Y(last.from) - Y(i) : 0;
            return (
              <g key={i} onClick={() => tap(i)} className={`sholo-pt ${movable ? "movable" : ""}`} transform={`translate(${X(i)} ${Y(i)})`}>
                <circle r={19} className="hit" />
                {c !== "." && (
                  <g key={arriving ? `a${room.board}` : "s"} className={`sholo-pc ${arriving ? (last.capture != null ? "jump" : "step") : ""} ${sel === i ? "sel" : ""}`}
                    style={{ "--dx": `${dx}px`, "--dy": `${dy}px` } as CSSProperties}>
                    {movable && sel === null && mine && <circle r={18} className="sholo-can" />}
                    <Marble side={c as SholoSide} />
                  </g>
                )}
                {targets.has(i) && <circle r={10} className="sholo-target" />}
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
              {t("🔥 You can capture more! Jump to a green spot")}
              <button className="btn glass small-btn" onClick={() => send({ type: "sholoEndTurn" })}>{t("End turn")}</button>
            </div>
          )}
          {room.drawOffer === opp && (
            <div className="draw-offer">
              {t("🤝 Opponent offers a draw")}
              <button className="btn primary small-btn" onClick={() => send({ type: "sholoDraw", action: "accept" })}>{t("Accept")}</button>
              <button className="btn glass small-btn" onClick={() => send({ type: "sholoDraw", action: "decline" })}>{t("No")}</button>
            </div>
          )}
          <div className="chess-actions">
            <button className="btn glass" disabled={room.drawOffer === mySide} onClick={() => send({ type: "sholoDraw", action: "offer" })}>
              {room.drawOffer === mySide ? t("Draw offer sent") : t("½ Offer draw")}
            </button>
            {confirmResign
              ? <button className="btn danger" onClick={() => { send({ type: "sholoResign" }); setConfirmResign(false); }}>{t("Sure? Resign")}</button>
              : <button className="btn glass" onClick={() => { setConfirmResign(true); setTimeout(() => setConfirmResign(false), 4000); }}>{t("🏳 Resign")}</button>}
            <button className="btn glass emoji-btn" onClick={() => { setEmojiOpen((o) => !o); setChatOpen(false); }} aria-label={t("Emoji")}>😊</button>
          </div>
        </>
      )}

      {emojiOpen && (
        <div className="emoji-bar">
          {CHESS_EMOJIS.map((e) => <button key={e} onClick={() => { send({ type: "sholoEmoji", emoji: e }); setEmojiOpen(false); }}>{e}</button>)}
        </div>
      )}

      {inviteOpen && (
        <InviteSheet friends={friends} game={`⚫ ${t("Sholo Guti")}`} busy={room.players.flatMap((p) => (p ? [p.id] : []))} invited={invited}
          onInvite={(id) => { send({ type: "invite", to: id }); setInvited((s) => new Set(s).add(id)); }} onClose={() => setInviteOpen(false)} />
      )}

      {chatOpen && <SholoChat room={room} me={me} send={send} onClose={() => setChatOpen(false)} />}

      {room.status === "over" && result && (
        <div className={`chess-result glass-card ${result.winner === mySide ? "won" : ""}`}>
          {result.winner === mySide && (
            <div className="confetti" aria-hidden>
              {CONFETTI.map((c, i) => <i key={i} style={{ left: `${c.left}%`, background: c.color, animationDelay: `${c.delay}s`, animationDuration: `${c.dur}s`, rotate: `${c.rot}deg` }} />)}
            </div>
          )}
          <h2>{resultText}</h2>
          <span className="muted">{REASON[result.reason]}</span>
          <div className="row-btns">
            <button className="btn primary" disabled={room.rematch.includes(me) || room.players.some((p) => !p)} onClick={() => send({ type: "sholoRematch" })}>
              {room.players.some((p) => !p) ? t("Opponent left") : room.rematch.includes(me) ? t("Waiting…") : room.rematch.length ? t("Play again (they're in)") : t("Play again")}
            </button>
            <button className="btn glass emoji-btn" onClick={() => { setEmojiOpen((o) => !o); setChatOpen(false); }} aria-label={t("Emoji")}>😊</button>
            <button className="btn glass" onClick={() => send({ type: "sholoLeave" })}>{t("Leave")}</button>
          </div>
        </div>
      )}
    </div>
  );
}

/** A glossy marble, drawn around (0, 0). */
function Marble({ side }: { side: SholoSide }) {
  return (
    <g className="marble">
      <ellipse cx="1.5" cy="7" rx="13" ry="5.5" className="m-shadow" />
      <circle r="14.5" fill={side === "a" ? "url(#sma)" : "url(#smb)"} className="m-body" />
      <circle r="14.5" className="m-rim" />
      <ellipse cx="-4.5" cy="-6" rx="5.5" ry="3.4" transform="rotate(-30 -4.5 -6)" className="m-shine" />
      <circle cx="5" cy="6" r="2" className="m-glint" />
    </g>
  );
}

function SholoChat({ room, me, send, onClose }: { room: SholoView; me: string; send: (m: ClientMessage) => void; onClose: () => void }) {
  const [text, setText] = useState("");
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [room.chat.length]);
  return (
    <div className="chess-chat glass-card">
      <div className="chess-chat-head"><b>{t("Game chat")}</b><button className="icon-btn small-x" onClick={onClose} aria-label={t("Close")}>✕</button></div>
      <div className="chess-chat-lines">
        {room.chat.length === 0 && <span className="muted small">{t("No messages yet")}</span>}
        {room.chat.map((c, i) => (
          <div key={i} className={`cline ${c.from === me ? "mine" : ""}`}><b>{c.from === me ? t("You") : c.name}:</b> {c.text}</div>
        ))}
        <div ref={end} />
      </div>
      <form className="composer" onSubmit={(e) => { e.preventDefault(); if (text.trim()) { send({ type: "sholoChat", text: text.trim() }); setText(""); } }}>
        <input value={text} onChange={(e) => setText(e.target.value)} maxLength={200} placeholder={t("Type…")} />
        <button className="send" disabled={!text.trim()}>➤</button>
      </form>
    </div>
  );
}
