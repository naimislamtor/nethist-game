import { firstName } from "../name";
import { Face } from "../tabs/Avatar";
import { useEffect, useRef, useState } from "react";
import { CHESS_EMOJIS, type Friend, FINISH, HOME_FIRST, kajanoOff, seatColors, type ClientMessage, type GameEvent, type GameState, type Move, type RoomView, type Seat } from "@game/shared";
import { Board, COLORS, DARK, Token, TokenDefs } from "./Board";
import { DiceThrow } from "./DiceThrow";
import { bn } from "../bn";
import { prizeText } from "./prize";
import { t } from "../i18n";
import { WaitStage } from "./WaitStage";
import { InviteSheet } from "./InviteSheet";
import { SoundButton } from "./SoundButton";

type Props = { room: RoomView; me: string; send: (m: ClientMessage) => void; coins: number | null; friends?: Friend[]; emoji?: { from: string; emoji: string; at: number } | null };

const RULES_NAME = { standard: t("Classic rules"), family: t("Family rules") };
const COLOR_NAMES = [t("Red"), t("Green"), t("Yellow"), t("Blue"), t("Purple"), t("Orange")];

const PLACE = [t("1st"), t("2nd"), t("3rd"), t("4th")];
const MEDAL = ["🥇", "🥈", "🥉", "4️⃣"];

function eventText(g: GameState, e: GameEvent | null): string {
  if (!e) return "";
  const name = "seat" in e ? firstName(g.seats[e.seat]?.name ?? "") : "";
  switch (e.type) {
    case "rolled": return e.noMoves ? t("{name} rolled {n}, no moves", { name, n: e.dice }) : "";
    case "threeSixes": return t("{name} rolled three sixes in a row! Turn lost", { name });
    case "moved":
      if (e.kind === "skip") return t("{name} passed", { name });
      if (e.kind === "kajano") return t("⬇ {name} pushed a piece back!", { name });
      if (e.cuts) return t("💥 {name} captured a piece! Roll again", { name });
      if (e.finished) return t("⬆ {name}'s piece reached home!", { name });
      return "";
    case "removed": return t("{name} is out of the game", { name });
    case "placed": return t("🏅 {name} finished {place}! The rest play on", { name, place: PLACE[e.place - 1] ?? String(e.place) });
    default: return "";
  }
}

function moveLabel(m: Move): string {
  const n = m.path.length;
  const who = m.pieces.length === 2 ? t("pair") : t("piece");
  switch (m.kind) {
    case "out": return t("Bring a piece out");
    case "single":
    case "jor":
      if (m.to === FINISH) return t("⬆ Move {who} home (finished)", { who });
      if (m.from >= HOME_FIRST) return t("⬆ {who} up · {n} steps", { who, n });
      return m.kind === "jor" ? t("Move pair · {n} steps", { n }) : t("Single piece · {n} steps", { n });
    case "kajano": return t("⬇ Push {who} back · {n} steps", { who, n });
    case "skip": return t("End turn without moving");
  }
}

function Avatar({ id, name, color, size = 44, ring }: { id?: string; name: string; color: number; size?: number; ring?: number | null }) {
  return (
    <span className="avatar" style={{
      width: size, height: size,
      background: ring != null ? `conic-gradient(#fff ${ring * 360}deg, #ffffff22 0)` : "transparent",
    }}>
      <span className="avatar-in" style={{ background: `linear-gradient(145deg, ${COLORS[color]}, ${DARK[color]})` }}>
        <Face id={id} name={name} />
      </span>
    </span>
  );
}

export function Room({ room, me, send, coins, friends = [], emoji = null }: Props) {
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [invited, setInvited] = useState<Set<string>>(new Set());
  const [inviteOpen, setInviteOpen] = useState(false);
  const g = room.game;
  const [selected, setSelected] = useState<number | null>(null);
  const [rolling, setRolling] = useState(false);
  const [rollSeat, setRollSeat] = useState<number | null>(null);
  const [, tick] = useState(0);
  const lastRolls = useRef(g?.rolls ?? 0);
  const boardRef = useRef<HTMLDivElement>(null);

  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 250); return () => clearInterval(t); }, []);
  useEffect(() => setSelected(null), [g?.counter, g?.phase, g?.turn]);
  // play the dice animation whenever anyone rolls
  useEffect(() => {
    if (!g || g.rolls === lastRolls.current) return;
    lastRolls.current = g.rolls;
    const seat = g.event && "seat" in g.event ? g.event.seat : g.turn;
    setRollSeat(seat);
    setRolling(true); // the die on the board calls onSettled when it stops
  }, [g?.rolls]);

  // safety net: never stay stuck on "rolling"
  useEffect(() => {
    if (!rolling) return;
    const t = setTimeout(() => { setRolling(false); setRollSeat(null); }, 4000);
    return () => clearTimeout(t);
  }, [rolling, g?.rolls]);

  const isHost = room.hostId === me;
  const colors = room.colors ?? seatColors(room.settings.seats);
  const s = room.settings;
  const settingsText = `${s.mode === "team" ? t("Teams (2 vs 2)") : t("Solo · {n} players", { n: s.seats })} · ${RULES_NAME[s.rules]} · ${t("{n} pieces", { n: s.pieces })}`
    + (room.entryFee ? ` · 🪙 ${bn(room.entryFee)}` : "");
  const coinChip = coins !== null && <span className="coin-badge">🪙 {bn(coins)}</span>;

  // ---------- waiting room / result ----------
  if (!g || g.phase === "over") {
    const full = room.seats.every(Boolean);
    const winners = g?.winners.map((i) => g.seats[i].name).join(t(" & "));
    const free = room.seats.filter((x) => !x).length;
    return (
      <>
        <WaitStage icon="🎲" game={t("Ludo")} mode={settingsText + (room.entryFee ? "" : ` · ${t("Free")}`)}
          code={room.code} hostId={room.hostId} me={me}
          seats={room.seats.map((seat, i) => seat ? {
            id: seat.playerId, name: seat.name + (seat.bot ? " 🤖" : ""), ring: `linear-gradient(160deg, #fff, ${COLORS[colors[i]]})`,
            tag: s.mode === "team" ? (i % 2 === 0 ? t("Team A") : t("Team B")) : COLOR_NAMES[colors[i]],
          } : null)}
          onLeave={() => send({ type: "leaveRoom" })}
          onInvite={!full ? () => setInviteOpen(true) : undefined}
          banner={<>
            {g && (
              <div className="stage-winner won">
                <b>🏆 {winners} {t("won!")}</b>
                {g.places && g.places.length > 2 && (
                  <span className="small place-list">{g.places.map((p, k) => `${MEDAL[k]} ${firstName(g.seats[p].name)}`).join("   ")}</span>
                )}
                {room.prizes?.map((p) => <span key={p.seat} className="small">{firstName(g.seats[p.seat].name)} +🪙 {bn(p.amount)}</span>)}
              </div>
            )}
            {s.seats === 2 && room.seats.some((x) => x?.playerId === me) && (() => {
              const mine = room.seats.findIndex((x) => x?.playerId === me);
              return (
                <div className="colour-row">
                  <span className="small">{t("Your colour")}</span>
                  {[0, 1, 2, 3].map((c) => (
                    <button key={c} className={`color-dot ${colors[mine] === c ? "on" : ""}`} style={{ background: COLORS[c] }}
                      disabled={colors[1 - mine] === c} aria-label={COLOR_NAMES[c]} onClick={() => send({ type: "pickColor", color: c })} />
                  ))}
                </div>
              );
            })()}
            {room.entryFee > 0 && <div className="stage-fee">🪙 {prizeText(room.entryFee, s)} · {t("10% board fee · humans only")}</div>}
          </>}
          action={isHost ? (
            <>
              {!full && room.entryFee === 0 && <button className="pill-btn white" onClick={() => send({ type: "addBot" })}>{t("🤖 Add bot")}</button>}
              <button className="pill-btn yellow" disabled={!full} onClick={() => send({ type: "startGame" })}>
                {!full ? t("{n} seats empty", { n: free }) : g ? `${t("Play again")}${room.rematchFee ? ` · 🪙 ${bn(room.rematchFee)}` : ""}` : t("Start")}
              </button>
            </>
          ) : <div className="pill-note">{t("Waiting for the host to start…")}</div>} />
        {inviteOpen && (
          <InviteSheet friends={friends} game={`🎲 ${t("Ludo")}`} busy={room.seats.flatMap((x) => (x ? [x.playerId] : []))} invited={invited}
            onInvite={(id) => { send({ type: "invite", to: id }); setInvited((v) => new Set(v).add(id)); }} onClose={() => setInviteOpen(false)} />
        )}
      </>
    );
  }

  // ---------- playing ----------
  const mySeat = g.seats.findIndex((x) => x.playerId === me);
  const myTurn = g.turn === mySeat;
  const current = g.seats[g.turn];
  const myMoves = myTurn && g.phase === "move" && !rolling ? g.moves : [];
  const movable = new Set(myMoves.flatMap((m) => m.pieces));
  // pieces standing together on one square count as one tap target: tapping either offers
  // every move from that square (one piece, or the pair together), so the player decides
  const sameSpot = (id: number) => {
    const p = g.pieces[id];
    return new Set(g.pieces.filter((q) => q.color === p.color && q.pos === p.pos && p.pos >= 0).map((q) => q.id).concat(id));
  };
  const movesFor = (id: number) => { const ids = sameSpot(id); return myMoves.filter((m) => m.pieces.some((x) => ids.has(x))); };
  const choices = selected !== null ? movesFor(selected) : [];
  const extra = myMoves.filter((m) => m.kind === "skip");
  const fraction = room.deadline ? Math.max(0, (room.deadline - Date.now()) / 30000) : null;
  const throwerSeat = rolling && rollSeat !== null ? rollSeat : g.turn;
  const throwerColor = g.seats[throwerSeat].color;
  const canRoll = myTurn && g.phase === "roll" && !rolling;

  const onPiece = (id: number) => {
    const ms = movesFor(id);
    if (ms.length === 1) send({ type: "move", moveId: ms[0].id });
    else setSelected(id);
  };
  // turn the board so my own corner is always bottom-left (corners: 0 TL, 1 TR, 2 BR, 3 BL)
  const turns = mySeat >= 0 ? (3 - g.seats[mySeat].color + 4) % 4 : 0;
  const at = (corner: number) => panel((corner - turns + 4) % 4);
  // six players: colours around the hexagon, counted from mine
  const six = s.seats === 6;
  const myColor6 = mySeat >= 0 ? g.seats[mySeat].color : 0;
  const ring = (k: number) => (myColor6 + k) % 6;
  const roll = (flick: boolean) => { setRolling(true); setRollSeat(g.turn); send({ type: "roll", flick }); };
  const rolledBy = g.event?.type === "rolled" ? g.event.seat : g.turn;

  const panel = (color: number) => {
    const i = g.seats.findIndex((x) => x.color === color);
    if (i < 0) return <div className="panel ghost-panel" />;
    const seat: Seat = g.seats[i];
    const turn = i === g.turn;
    return (
      <div className={`panel ${turn ? "turn" : ""} ${seat.removed ? "out" : ""}`} style={{ ["--c" as string]: COLORS[color] }}>
        <span className="tappable" data-pid={seat.playerId} data-pname={seat.name}><Avatar id={seat.playerId} name={seat.name} color={color} ring={turn ? fraction ?? 1 : null} /></span>
        <div className="panel-text">
          <b>{(g.places ?? []).includes(i) && <span className="place-medal">{MEDAL[g.places!.indexOf(i)]}</span>}{seat.bot ? seat.name : firstName(seat.name)}{seat.bot && " 🤖"}</b>
          <span className="small muted nowrap">{i === mySeat ? t("You") : seat.removed ? t("Out") : COLOR_NAMES[color]}{s.rules === "family" ? ` · ${kajanoOff(g, i) ? t("push-backs off") : t("push-backs {n}", { n: seat.kajanoLeft })}` : ""}</span>
        </div>
        <span className="dice-slot" data-dice-anchor={color} />
        {emoji && emoji.from === seat.playerId && Date.now() - emoji.at < 2500 && <span className="emoji-pop" key={emoji.at}>{emoji.emoji}</span>}
      </div>
    );
  };

  const status = rolling ? t("Rolling…")
    : myTurn && g.phase === "roll" ? t("👆 Swipe the dice to throw, or tap")
    : myTurn && g.phase === "move" ? (choices.length > 1 ? t("How do you want to move?") : t("Tap the piece you want to move"))
    : t("{name}'s turn", { name: firstName(current.name) });

  return (
    <main className="screen game-screen">
      <div className="topbar">
        <button className="icon-btn" onClick={() => { if (confirm(room.entryFee ? t("If you leave you're out and the entry fee is not refunded. Sure?") : t("If you leave you're out of the game. Sure?"))) send({ type: "leaveRoom" }); }} aria-label={t("Leave game")}>✕</button>
        <span className="chip">{settingsText}</span>
        {coinChip}
        <SoundButton />
      </div>
      <div className="table">
        {six ? <div className="panels three">{panel(ring(1))}{panel(ring(2))}{panel(ring(3))}</div> : <div className="panels">{at(0)}{at(1)}</div>}
        <div className="board-wrap" ref={boardRef}>
          <Board game={g} movable={movable} selected={selected} onPiece={onPiece} rotation={turns} myColor={myColor6} />
        </div>
        {six ? <div className="panels three">{panel(ring(0))}{panel(ring(5))}{panel(ring(4))}</div> : <div className="panels">{at(3)}{at(2)}</div>}
        <DiceThrow rollsKey={g.rolls} value={g.dice} throwerColor={throwerColor} rollerColor={g.seats[rolledBy].color} flick={!!room.flick} board={boardRef} color={COLORS[throwerColor]}
          canThrow={canRoll} onThrow={roll} onSettled={() => { setRolling(false); setRollSeat(null); }} />
      </div>

      <div className="status-bar">
        {mySeat >= 0 && <button className="icon-btn ludo-emoji-btn" onClick={() => setEmojiOpen((o) => !o)} aria-label={t("Emoji")}>😊</button>}
        <b>{status}</b>
        {!rolling && eventText(g, g.event) && <span className="event">{eventText(g, g.event)}</span>}
      </div>
      {emojiOpen && (
        <div className="emoji-bar ludo-emoji-bar">
          {CHESS_EMOJIS.map((e) => <button key={e} onClick={() => { send({ type: "ludoEmoji", emoji: e }); setEmojiOpen(false); }}>{e}</button>)}
        </div>
      )}
      {myTurn && g.phase === "move" && !rolling && (choices.length > 1 || extra.length > 0) && (
        <div className="choices">
          {choices.length > 1 && choices.map((m) => <button key={m.id} className={`btn ${m.kind === "kajano" ? "kajano" : "primary"}`} onClick={() => send({ type: "move", moveId: m.id })}>{moveLabel(m)}</button>)}
          {extra.map((m) => <button key={m.id} className="btn glass" onClick={() => send({ type: "move", moveId: m.id })}>{moveLabel(m)}</button>)}
        </div>
      )}
    </main>
  );
}

/** Small decorative row of tokens, used on the home screen. */
export function TokenRow() {
  return (
    <svg viewBox="-0.6 -0.6 4.2 1.2" className="token-row" aria-hidden>
      <TokenDefs />
      {[0, 1, 2, 3].map((c) => <g key={c} transform={`translate(${c},0)`} className="float" style={{ animationDelay: `${c * 0.2}s` }}><Token color={c} /></g>)}
    </svg>
  );
}
