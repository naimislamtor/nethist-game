// A Rongberong table: opponents around the top, the piles in the middle, my hand at the bottom.
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { CHESS_EMOJIS, RONG_COLORS, RONG_MAX_PLAYERS, RONG_TURN_MS, rongCanPlay, type ClientMessage, type Friend, type RongCard, type RongColor, type RongView } from "@game/shared";
import { Avatar } from "../tabs/Avatar";
import { bn } from "../bn";
import { InviteSheet } from "../game/InviteSheet";
import { WaitStage } from "../game/WaitStage";
import { CONFETTI, cardSfx, sfx, sfx2 } from "../game/sfx";
import { SoundButton } from "../game/SoundButton";
import { SAY_MS, useSays } from "./say";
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

  const myIndex = room.players.findIndex((p) => p.id === me);
  const n = room.players.length;
  const playing = room.status === "playing";
  const myTurn = playing && room.turn === myIndex;
  const turnLeft = Math.max(0, room.turnLeft - (Date.now() - got.current));

  // new cards in my hand slide in; sounds for what happened
  const prevHand = useRef<Set<number>>(new Set(room.hand.map((c) => c.id)));
  const fresh = useMemo(() => new Set(room.hand.filter((c) => !prevHand.current.has(c.id)).map((c) => c.id)), [room.hand]);
  const prev = useRef({ seq: room.last?.seq ?? 0, myTurn, status: room.status });
  const prevCounts = useRef(new Map(room.players.map((pl) => [pl.id, pl.count])));
  const deckRef = useRef<HTMLButtonElement>(null);
  const pileRef = useRef<HTMLDivElement>(null);
  /** where a player sits on screen (my hand for me) */
  const spotOf = (id: string): DOMRect | null => {
    const el = id === me ? handRef.current : document.querySelector(`[data-rong-seat="${CSS.escape(id)}"]`);
    return el ? el.getBoundingClientRect() : null;
  };
  const flyDraw = (id: string, k: number) => {
    const from = deckRef.current?.getBoundingClientRect(), to = spotOf(id);
    if (!from || !to) return;
    for (let i = 0; i < k; i++) {
      const el = document.createElement("div");
      el.className = "rcard back rong-flyer";
      el.innerHTML = '<span class="rc-back-in"><b>RB</b></span>';
      el.style.left = `${from.left + from.width / 2 - 34}px`;
      el.style.top = `${from.top + from.height / 2 - 48}px`;
      document.body.appendChild(el);
      const dx = to.left + to.width / 2 - (from.left + from.width / 2), dy = to.top + to.height / 2 - (from.top + from.height / 2);
      const a = el.animate([
        { transform: "translate(0,0) scale(1) rotate(0deg)", opacity: 1 },
        { transform: `translate(${dx * 0.5}px, ${dy * 0.5 - 40}px) scale(.9) rotate(${dx > 0 ? 12 : -12}deg)`, opacity: 1, offset: 0.55 },
        { transform: `translate(${dx}px, ${dy}px) scale(${id === me ? 1 : 0.45}) rotate(0deg)`, opacity: 0.2 },
      ], { duration: 480, delay: i * 140, easing: "cubic-bezier(.3,.7,.3,1)", fill: "both" });
      setTimeout(cardSfx.draw, i * 140);
      a.onfinish = () => el.remove();
      setTimeout(() => el.remove(), 2000 + i * 140);
    }
  };
  useEffect(() => {
    got.current = Date.now();
    prevHand.current = new Set(room.hand.map((c) => c.id));
    const p = prev.current, last = room.last;
    if (last && last.seq !== p.seq) {
      if (last.kind === "play") {
        cardSfx.play();
        const v = last.card.v;
        if (v === "skip") setTimeout(cardSfx.skip, 250);
        else if (v === "rev") setTimeout(cardSfx.reverse, 250);
        else if (v === "d2" || v === "w4") setTimeout(cardSfx.plus, 250);
        else if (v === "wild") setTimeout(cardSfx.wild, 250);
      }
      else if (last.kind === "call") cardSfx.one();
      else if (last.kind === "caught") cardSfx.caught();
      else if (last.kind === "w4challenge") cardSfx.caught();
    }
    // cards that went into someone's hand fly there from the deck, one after another
    const before = prevCounts.current;
    room.players.forEach((pl) => {
      const more = pl.count - (before.get(pl.id) ?? pl.count);
      if (more > 0 && room.status === "playing" && p.status === "playing") flyDraw(pl.id, Math.min(more, 8));
    });
    prevCounts.current = new Map(room.players.map((pl) => [pl.id, pl.count]));
    if (myTurn && !p.myTurn) setTimeout(sfx2.turn, 250);
    if (p.status === "playing" && room.status === "over" && room.winner === me) sfx.win();
    if (!myTurn) setPick(null);
    prev.current = { seq: last?.seq ?? 0, myTurn, status: room.status };
  }, [room]); // eslint-disable-line react-hooks/exhaustive-deps

  const nameOf = (id: string) => (id === me ? t("You") : room.players.find((p) => p.id === id)?.name ?? t("Someone"));
  const top = room.top, color = room.color;
  const canPlay = (c: RongCard) => myTurn && !room.w4 && !!top && !!color && (room.drawn === null || room.drawn === c.id) && rongCanPlay(c, top, color);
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
      case "w4take": return t("{name} took +4", { name: nameOf(l.by) });
      case "w4challenge": return l.won
        ? t("🚨 Challenge won! {name} had the colour and draws 4", { name: nameOf(l.who) })
        : t("❌ Challenge lost! {name} draws 6", { name: nameOf(l.by) });
      default: return null;
    }
  })();
  // the played card flies from where that player sits to the pile (measured on screen)
  const [playedFrom, setPlayedFrom] = useState<{ seq: number; x: number; y: number } | null>(null);
  useLayoutEffect(() => {
    const l = room.last;
    if (!l || l.kind !== "play") return;
    const from = spotOf(l.by), pile = pileRef.current?.getBoundingClientRect();
    if (!from || !pile) return;
    setPlayedFrom({ seq: l.seq, x: from.left + from.width / 2 - (pile.left + pile.width / 2), y: from.top + from.height / 2 - (pile.top + pile.height / 2) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [room.last?.seq]);
  const flyIn = playedFrom && playedFrom.seq === room.last?.seq ? playedFrom : null;

  const iCanCall = playing && me_ && !me_.called && (me_.count === 1 || (me_.count === 2 && myTurn));
  const hand = [...room.hand].sort((a, b) => "rygbw".indexOf(a.c) - "rygbw".indexOf(b.c) || a.v.localeCompare(b.v));
  const fanStep = hand.length < 2 ? 68 : Math.min(54, Math.max(12, (handW - 64 - 68) / (hand.length - 1)));

  const inviteSheet = inviteOpen && (
    <InviteSheet friends={friends} game={`🎴 ${t("Rongberong")}`} busy={room.players.map((p) => p.id)} invited={invited}
      onInvite={(id) => { send({ type: "invite", to: id }); setInvited((s) => new Set(s).add(id)); }} onClose={() => setInviteOpen(false)} />
  );

  if (!playing) {
    const seats = Array.from({ length: Math.max(4, room.players.length + (room.players.length < RONG_MAX_PLAYERS && room.players.length % 2 === 0 ? 2 : 1)) }, (_, i) => room.players[i] ?? null).slice(0, RONG_MAX_PLAYERS);
    return (
      <>
        <WaitStage icon="🎴" game={t("Rongberong")} mode={`${room.visibility === "public" ? t("Open to all") : t("Private")} · ${t("Free")}`}
          code={room.code} hostId={room.hostId} me={me} seats={seats} chat={[]} emoji={emoji}
          onChat={(text) => send({ type: "rongChat", text })} onEmoji={(e) => send({ type: "rongEmoji", emoji: e })}
          onLeave={() => send({ type: "rongLeave" })}
          onInvite={room.players.length < RONG_MAX_PLAYERS ? () => setInviteOpen(true) : undefined}
          banner={room.status === "over" && room.winner ? (
            <div className={`stage-winner ${room.winner === me ? "won" : ""}`}>
              {room.winner === me && (
                <div className="confetti" aria-hidden>
                  {CONFETTI.map((c, i) => <i key={i} style={{ left: `${c.left}%`, background: c.color, animationDelay: `${c.delay}s`, animationDuration: `${c.dur}s`, rotate: `${c.rot}deg` }} />)}
                </div>
              )}
              <Avatar id={room.winner} name={room.players.find((p) => p.id === room.winner)?.name ?? nameOf(room.winner)} size={40} />
              <b>{room.winner === me ? t("You won! 🏆") : t("{name} won! 🏆", { name: nameOf(room.winner) })}</b>
            </div>
          ) : undefined}
          action={room.hostId === me
            ? <button className="pill-btn yellow" disabled={room.players.length < 2} onClick={() => send({ type: "rongStart" })}>
                {room.players.length < 2 ? t("Waiting for one more…") : room.status === "over" ? t("Play again") : t("Start")}
              </button>
            : <div className="pill-note">{t("👑 The host will start the game…")}</div>} />
        {inviteSheet}
        <Marquee me={me} />
      </>
    );
  }

  return (
    <div className="chess-screen rong-screen">
      <div className="chess-top">
        <button className="icon-btn" onClick={() => {
          if (playing && !confirm(t("If you leave, your cards are out of the game. Leave?"))) return;
          send({ type: "rongLeave" });
        }} aria-label={t("Leave")}>←</button>
        <b>🎴 {t("Rongberong")}</b>
        {playing && <span className={`turn-chip ${myTurn ? "mine" : ""}`}>{myTurn ? t("⚡ Your turn") : `⏳ ${room.players[room.turn]?.name ?? ""}`}</span>}
        <SoundButton />
        <button className={`icon-btn chat-btn ${chatOpen ? "on" : ""}`} onClick={() => { setChatOpen((o) => !o); setEmojiOpen(false); }} aria-label={t("Chat")}>💬</button>
      </div>

      {playing && (
        <>
          <div className={`rong-opps n${opponents.length}`}>
            {opponents.map(({ p, i }) => (
              <div key={p.id} data-rong-seat={p.id} className={`rong-opp ${room.turn === i ? "active" : ""} ${p.connected ? "" : "away"}`}>
                <span className="rong-ring" style={ring(i)}><Avatar tap id={p.id} name={p.name} size={46} online={p.connected} /></span>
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
            <button ref={deckRef} className={`rong-deck ${myTurn && room.drawn === null && !room.w4 ? "ready" : ""}`} disabled={!myTurn || room.drawn !== null || !!room.w4}
              onClick={() => send({ type: "rongDraw" })} aria-label={t("Draw a card")}>
              <Card back className="d3" /><Card back className="d2" /><Card back className="d1" />
              <em>{bn(room.deck)}</em>
              {myTurn && room.drawn === null && !room.w4 && <span className="deck-hint">{t("Draw")}</span>}
            </button>
            <div className="rong-pile" ref={pileRef}>
              <span className="pile-under u1" /><span className="pile-under u2" />
              {top && (
                <Card key={`${room.last?.seq ?? 0}-${flyIn ? 1 : 0}`} card={top} className={flyIn ? "landed" : ""}
                  style={flyIn ? ({ "--fx": `${flyIn.x}px`, "--fy": `${flyIn.y}px` } as CSSProperties) : undefined} />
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

      {myTurn && room.w4?.victim === me && (
        <div className="sheet-back w4-back">
          <div className="w4-card glass-card">
            <b className="w4-title">{t("{name} played Wild +4 on you", { name: nameOf(room.w4.by) })}</b>
            <p className="small">{t("Challenge if you think they had a card of the colour on the table. If they did, they draw 4. If not, you draw 6.")}</p>
            <div className="w4-btns">
              <button className="btn glass" onClick={() => send({ type: "rongW4", challenge: false })}>{t("Take +4")}</button>
              <button className="btn primary w4-challenge" onClick={() => send({ type: "rongW4", challenge: true })}>{t("🚨 Challenge!")}</button>
            </div>
            <span className="w4-time"><i style={{ width: `${Math.min(100, (turnLeft / 10000) * 100)}%` }} /></span>
          </div>
        </div>
      )}
      {!myTurn && room.w4 && <div className="rong-banner w4-wait">{t("{name} is deciding: take +4 or challenge…", { name: nameOf(room.w4.victim) })}</div>}

      {inviteSheet}

      {chatOpen && <SayBox send={send} onClose={() => setChatOpen(false)} />}
      <Marquee me={me} />
    </div>
  );
}

/** One line to type in; what you send floats across everyone's screen once (not saved). */
function SayBox({ send, onClose }: { send: (m: ClientMessage) => void; onClose: () => void }) {
  const [text, setText] = useState("");
  return (
    <form className="say-box" onSubmit={(e) => { e.preventDefault(); const v = text.trim(); if (v) { send({ type: "rongChat", text: v }); setText(""); } }}>
      <input autoFocus value={text} onChange={(e) => setText(e.target.value)} maxLength={120} placeholder={t("Say something…")} />
      <button className="send" disabled={!text.trim()} aria-label={t("Send")}>➤</button>
      <button type="button" className="icon-btn small-x" onClick={onClose} aria-label={t("Close")}>✕</button>
    </form>
  );
}

function Marquee({ me }: { me: string }) {
  const says = useSays();
  return (
    <div className="say-layer" aria-live="polite">
      {says.map((m) => (
        <div key={m.key} className={`say-line lane-${m.lane} ${m.from === me ? "mine" : ""}`} style={{ animationDuration: `${SAY_MS}ms` }}>
          <b>{m.from === me ? t("You") : m.name}:</b> {m.text}
        </div>
      ))}
    </div>
  );
}

