// A Rongberong table: opponents around the top, the piles in the middle, my hand at the bottom.
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { CHESS_EMOJIS, RONG_COLORS, RONG_MAX_PLAYERS, RONG_TURN_MS, rongCanPlay, type ClientMessage, type Friend, type RongCard, type RongColor, type RongView } from "@game/shared";
import { Avatar } from "../tabs/Avatar";
import { bn } from "../bn";
import { InviteSheet } from "../game/InviteSheet";
import { CONFETTI, sfx, sfx2 } from "../game/sfx";
import { Card, COLOR_NAME, cardName } from "./Card";
import { t } from "../i18n";

type Emoji = { from: string; emoji: string; at: number } | null;
type Props = { room: RongView; me: string; send: (m: ClientMessage) => void; friends: Friend[]; emoji: Emoji };

export function RongRoom({ room, me, send, friends, emoji }: Props) {
  const [pick, setPick] = useState<RongCard | null>(null);
  const [chatOpen, setChatOpen] = useState(false);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [invited, setInvited] = useState<Set<string>>(new Set());
  const [seenChat, setSeenChat] = useState(room.chat.length);
  const [copied, setCopied] = useState(false);
  const [, tick] = useState(0);
  const handRef = useRef<HTMLDivElement>(null);
  const [handW, setHandW] = useState(360);
  useEffect(() => {
    const el = handRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setHandW(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, [room.status]);
  const got = useRef(Date.now());
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 200); return () => clearInterval(t); }, []);
  useEffect(() => { if (chatOpen) setSeenChat(room.chat.length); }, [chatOpen, room.chat.length]);

  const myIndex = room.players.findIndex((p) => p.id === me);
  const n = room.players.length;
  const playing = room.status === "playing";
  const myTurn = playing && room.turn === myIndex;
  const turnLeft = Math.max(0, room.turnLeft - (Date.now() - got.current));

  // new cards in my hand slide in; sounds for what happened
  const prevHand = useRef<Set<number>>(new Set(room.hand.map((c) => c.id)));
  const fresh = useMemo(() => new Set(room.hand.filter((c) => !prevHand.current.has(c.id)).map((c) => c.id)), [room.hand]);
  const prev = useRef({ seq: room.last?.seq ?? 0, myTurn, status: room.status });
  useEffect(() => {
    got.current = Date.now();
    prevHand.current = new Set(room.hand.map((c) => c.id));
    const p = prev.current, last = room.last;
    if (last && last.seq !== p.seq) {
      if (last.kind === "play") sfx.move();
      else if (last.kind === "draw" || last.kind === "timeout") sfx2.draw();
      else if (last.kind === "caught" || last.kind === "call") sfx2.alarm();
    }
    if (myTurn && !p.myTurn) setTimeout(sfx2.turn, 250);
    if (p.status === "playing" && room.status === "over" && room.winner === me) sfx.win();
    if (!myTurn) setPick(null);
    prev.current = { seq: last?.seq ?? 0, myTurn, status: room.status };
  }, [room]); // eslint-disable-line react-hooks/exhaustive-deps

  const nameOf = (id: string) => (id === me ? t("You") : room.players.find((p) => p.id === id)?.name ?? t("Someone"));
  const top = room.top, color = room.color;
  const canPlay = (c: RongCard) => myTurn && !!top && !!color && (room.drawn === null || room.drawn === c.id) && rongCanPlay(c, top, color);
  const play = (c: RongCard) => {
    if (!canPlay(c)) return;
    if (c.c === "w") return setPick(c);
    send({ type: "rongPlay", card: c.id });
  };

  // opponents in turn order, starting after me
  const opponents = myIndex < 0 ? room.players.map((p, i) => ({ p, i })) : Array.from({ length: n - 1 }, (_, k) => { const i = (myIndex + 1 + k) % n; return { p: room.players[i], i }; });
  const me_ = room.players[myIndex];
  const showEmoji = (id: string) => emoji && emoji.from === id && Date.now() - emoji.at < 2500;
  const ring = (i: number) => (playing && room.turn === i ? ({ "--t": `${(turnLeft / RONG_TURN_MS) * 360}deg` } as CSSProperties) : undefined);

  const banner = (() => {
    const l = room.last;
    if (!l || !playing) return null;
    switch (l.kind) {
      case "start": return t("🎴 Game on!");
      case "play":
        if (l.card.v === "skip") return t("⊘ {name} played Skip!", { name: nameOf(l.by) });
        if (l.card.v === "rev") return t("⇄ Direction reversed!");
        if (l.card.v === "d2") return t("+2! {name} makes the next player draw", { name: nameOf(l.by) });
        if (l.card.v === "w4") return t("+4! Colour is now {c}", { c: COLOR_NAME[l.color] });
        if (l.card.v === "wild") return t("★ Colour is now {c}", { c: COLOR_NAME[l.color] });
        return null;
      case "call": return t("📣 {name}: One!", { name: nameOf(l.by) });
      case "caught": return t("🚨 {name} got caught! +2", { name: nameOf(l.who) });
      case "timeout": return t("⏰ {name} ran out of time", { name: nameOf(l.by) });
      case "left": return t("👋 {name} left", { name: l.name });
      default: return null;
    }
  })();
  const playedFrom = (() => {
    const l = room.last;
    if (!l || l.kind !== "play") return null;
    if (l.by === me) return { x: 0, y: 260 };
    const k = opponents.findIndex((o) => o.p.id === l.by);
    const span = Math.max(1, opponents.length - 1);
    return { x: opponents.length === 1 ? 0 : -150 + (300 * k) / span, y: -200 };
  })();

  const unread = room.chat.length - seenChat;
  const iCanCall = playing && me_ && !me_.called && (me_.count === 1 || (me_.count === 2 && myTurn));
  const hand = [...room.hand].sort((a, b) => "rygbw".indexOf(a.c) - "rygbw".indexOf(b.c) || a.v.localeCompare(b.v));
  const fanStep = hand.length < 2 ? 68 : Math.min(54, Math.max(12, (handW - 64 - 68) / (hand.length - 1)));

  return (
    <div className="chess-screen rong-screen">
      <div className="chess-top">
        <button className="icon-btn" onClick={() => {
          if (playing && !confirm(t("If you leave, your cards are out of the game. Leave?"))) return;
          send({ type: "rongLeave" });
        }} aria-label={t("Leave")}>←</button>
        <b>🎴 {t("Rongberong")}</b>
        {playing && <span className={`turn-chip ${myTurn ? "mine" : ""}`}>{myTurn ? t("⚡ Your turn") : `⏳ ${room.players[room.turn]?.name ?? ""}`}</span>}
        <button className="icon-btn chat-btn" onClick={() => { setChatOpen((o) => !o); setEmojiOpen(false); }} aria-label={t("Chat")}>
          💬{unread > 0 && !chatOpen && <span className="badge">{bn(unread)}</span>}
        </button>
      </div>

      {room.status !== "playing" && (
        <div className="rong-wait">
          {room.status === "over" && room.winner && (
            <div className={`chess-result glass-card ${room.winner === me ? "won" : ""}`}>
              {room.winner === me && (
                <div className="confetti" aria-hidden>
                  {CONFETTI.map((c, i) => <i key={i} style={{ left: `${c.left}%`, background: c.color, animationDelay: `${c.delay}s`, animationDuration: `${c.dur}s`, rotate: `${c.rot}deg` }} />)}
                </div>
              )}
              <Avatar id={room.winner} name={nameOf(room.winner)} size={64} />
              <h2>{room.winner === me ? t("You won! 🏆") : t("{name} won! 🏆", { name: nameOf(room.winner) })}</h2>
            </div>
          )}
          <div className="ticket" onClick={() => { void navigator.clipboard?.writeText(room.code); setCopied(true); }}>
            <span className="muted small">{room.visibility === "public" ? t("🌐 Open to all") : t("🔒 Private")} · {t("Room code · tap to copy")}</span>
            <span className="code">{room.code}</span>
            <span className="small">{copied ? t("✓ Copied") : t("Send the code to your friends")}</span>
          </div>
          <div className="rong-seats">
            {Array.from({ length: RONG_MAX_PLAYERS }, (_, i) => room.players[i]).map((p, i) => (
              <div key={p?.id ?? `e${i}`} className={`rong-seat ${p ? "" : "empty"}`}>
                {p ? <Avatar id={p.id} name={p.name} size={52} online={p.connected} /> : <span className="seat-plus">＋</span>}
                <span className="small">{p ? (p.id === me ? t("You") : p.name) : t("Empty")}{p?.id === room.hostId ? " 👑" : ""}</span>
              </div>
            ))}
          </div>
          {room.players.length < RONG_MAX_PLAYERS && <button className="invite-big" onClick={() => setInviteOpen(true)}>{t("➕ Invite friends")}</button>}
          {room.hostId === me
            ? <button className="btn primary big" disabled={room.players.length < 2} onClick={() => send({ type: "rongStart" })}>
                {room.players.length < 2 ? t("Waiting for one more…") : room.status === "over" ? t("▶ Play again") : t("▶ Start game ({n} players)", { n: room.players.length })}
              </button>
            : <div className="empty-card">{t("👑 The host will start the game…")}</div>}
        </div>
      )}

      {playing && (
        <>
          <div className={`rong-opps n${opponents.length}`}>
            {opponents.map(({ p, i }) => (
              <div key={p.id} className={`rong-opp ${room.turn === i ? "active" : ""} ${p.connected ? "" : "away"}`}>
                <span className="rong-ring" style={ring(i)}><Avatar id={p.id} name={p.name} size={46} online={p.connected} /></span>
                {showEmoji(p.id) && <span className="emoji-pop" key={emoji!.at}>{emoji!.emoji}</span>}
                <b className="small">{p.name}</b>
                <span className="rong-backs" aria-label={t("{n} cards", { n: p.count })}>
                  {Array.from({ length: Math.min(p.count, 7) }, (_, k) => <Card key={k} back small style={{ "--k": k, "--m": Math.min(p.count, 7) } as CSSProperties} />)}
                  <em>{bn(p.count)}</em>
                </span>
                {p.called && p.count === 1 && <span className="ek-badge">{t("One!")}</span>}
                {room.catchable.includes(p.id) && <button className="catch-btn" onClick={() => send({ type: "rongCatch", who: p.id })}>{t("🚨 Catch!")}</button>}
              </div>
            ))}
          </div>

          <div className={`rong-table col-${color ?? "w"}`}>
            <span className={`rong-dir ${room.dir === 1 ? "cw" : "ccw"}`} aria-hidden>{room.dir === 1 ? "↻" : "↺"}</span>
            <button className={`rong-deck ${myTurn && room.drawn === null ? "ready" : ""}`} disabled={!myTurn || room.drawn !== null}
              onClick={() => send({ type: "rongDraw" })} aria-label={t("Draw a card")}>
              <Card back className="d3" /><Card back className="d2" /><Card back className="d1" />
              <em>{bn(room.deck)}</em>
              {myTurn && room.drawn === null && <span className="deck-hint">{t("Draw")}</span>}
            </button>
            <div className="rong-pile">
              <span className="pile-under u1" /><span className="pile-under u2" />
              {top && (
                <Card key={room.last?.seq ?? 0} card={top} className={playedFrom ? "landed" : ""}
                  style={playedFrom ? ({ "--fx": `${playedFrom.x}px`, "--fy": `${playedFrom.y}px` } as CSSProperties) : undefined} />
              )}
              {top?.c === "w" && color && <span className={`chosen col-${color}`}>{COLOR_NAME[color]}</span>}
            </div>
            {banner && <div key={room.last?.seq} className="rong-banner">{banner}</div>}
          </div>

          <div className={`rong-me ${myTurn ? "active" : ""}`}>
            <span className="rong-ring" style={ring(myIndex)}><Avatar id={me} name={me_?.name ?? ""} size={42} online /></span>
            {showEmoji(me) && <span className="emoji-pop" key={emoji!.at}>{emoji!.emoji}</span>}
            <span className="person-info"><b>{t("You")}</b><span className="small muted">{t("{n} cards", { n: room.hand.length })}{me_?.called ? ` · ${t("called One!")}` : ""}</span></span>
            {iCanCall && <button className="ek-btn" onClick={() => send({ type: "rongCall" })}>{t("📣 One!")}</button>}
            {myTurn && room.drawn !== null && <button className="btn glass small-btn" onClick={() => send({ type: "rongPass" })}>{t("Keep it ➜")}</button>}
            <button className="btn glass emoji-btn" onClick={() => { setEmojiOpen((o) => !o); setChatOpen(false); }} aria-label={t("Emoji")}>😊</button>
          </div>

          <div className="rong-hand" ref={handRef} style={{ "--step": `${fanStep}px`, "--n": hand.length } as CSSProperties}>
            {hand.map((c, k) => {
              const ok = canPlay(c);
              return (
                <Card key={c.id} card={c} onClick={() => play(c)}
                  className={`in-hand ${ok ? "ok" : myTurn ? "dim" : ""} ${fresh.has(c.id) ? "fresh" : ""} ${room.drawn === c.id ? "drawn" : ""}`}
                  style={{ "--k": k, "--mid": (hand.length - 1) / 2 } as CSSProperties} />
              );
            })}
          </div>
        </>
      )}

      {emojiOpen && (
        <div className="emoji-bar">
          {CHESS_EMOJIS.map((e) => <button key={e} onClick={() => { send({ type: "rongEmoji", emoji: e }); setEmojiOpen(false); }}>{e}</button>)}
        </div>
      )}
      {!playing && (
        <div className="chess-actions">
          <button className="btn glass emoji-btn" onClick={() => { setEmojiOpen((o) => !o); setChatOpen(false); }} aria-label={t("Emoji")}>😊</button>
          <button className="btn glass" onClick={() => send({ type: "rongLeave" })}>{t("Leave")}</button>
        </div>
      )}

      {pick && (
        <div className="sheet-back" onClick={() => setPick(null)}>
          <div className="color-pick" onClick={(e) => e.stopPropagation()}>
            <b>{t("{card}: which colour?", { card: cardName(pick) })}</b>
            <div>
              {RONG_COLORS.map((c: RongColor) => (
                <button key={c} className={`cp col-${c}`} onClick={() => { send({ type: "rongPlay", card: pick.id, color: c }); setPick(null); }}>{COLOR_NAME[c]}</button>
              ))}
            </div>
          </div>
        </div>
      )}

      {inviteOpen && (
        <InviteSheet friends={friends} game={`🎴 ${t("Rongberong")}`} busy={room.players.map((p) => p.id)} invited={invited}
          onInvite={(id) => { send({ type: "invite", to: id }); setInvited((s) => new Set(s).add(id)); }} onClose={() => setInviteOpen(false)} />
      )}

      {chatOpen && <RongChat room={room} me={me} send={send} onClose={() => setChatOpen(false)} />}
    </div>
  );
}

function RongChat({ room, me, send, onClose }: { room: RongView; me: string; send: (m: ClientMessage) => void; onClose: () => void }) {
  const [text, setText] = useState("");
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [room.chat.length]);
  return (
    <div className="chess-chat glass-card rong-chat">
      <div className="chess-chat-head"><b>{t("Game chat")}</b><button className="icon-btn small-x" onClick={onClose} aria-label={t("Close")}>✕</button></div>
      <div className="chess-chat-lines">
        {room.chat.length === 0 && <span className="muted small">{t("No messages yet")}</span>}
        {room.chat.map((c, i) => (
          <div key={i} className={`cline ${c.from === me ? "mine" : ""}`}><b>{c.from === me ? t("You") : c.name}:</b> {c.text}</div>
        ))}
        <div ref={end} />
      </div>
      <form className="composer" onSubmit={(e) => { e.preventDefault(); if (text.trim()) { send({ type: "rongChat", text: text.trim() }); setText(""); } }}>
        <input value={text} onChange={(e) => setText(e.target.value)} maxLength={200} placeholder={t("Type…")} />
        <button className="send" disabled={!text.trim()}>➤</button>
      </form>
    </div>
  );
}
