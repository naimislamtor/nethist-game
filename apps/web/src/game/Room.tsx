import { Face } from "../tabs/Avatar";
import { useEffect, useRef, useState } from "react";
import { type Friend, COLOR_NAMES, FINISH, HOME_FIRST, seatColors, type ClientMessage, type GameEvent, type GameState, type Move, type RoomView, type Seat } from "@game/shared";
import { Board, COLORS, DARK, Token, TokenDefs } from "./Board";
import { DiceThrow } from "./DiceThrow";
import { bn } from "../bn";
import { prizeText } from "./prize";

type Props = { room: RoomView; me: string; send: (m: ClientMessage) => void; coins: number | null; friends?: Friend[] };

const RULES_NAME = { standard: "সাধারণ নিয়ম", family: "পারিবারিক নিয়ম" };

function eventText(g: GameState, e: GameEvent | null): string {
  if (!e) return "";
  const name = "seat" in e ? g.seats[e.seat]?.name : "";
  switch (e.type) {
    case "rolled": return e.noMoves ? `${name} ${bn(e.dice)} পেয়েছে, চাল নেই` : "";
    case "threeSixes": return `${name} পরপর তিনবার ছক্কা! দান বাতিল`;
    case "moved":
      if (e.kind === "skip") return `${name} দান ছেড়ে দিয়েছে`;
      if (e.kind === "kajano") return `⬇ ${name} গুটি কাজিয়েছে!`;
      if (e.cuts) return `💥 ${name} গুটি কেটেছে! আবার দান`;
      if (e.finished) return `⬆ ${name}-এর গুটি উঠে গেছে!`;
      return "";
    case "removed": return `${name} খেলা থেকে বাদ পড়েছে`;
    default: return "";
  }
}

function moveLabel(m: Move): string {
  const n = bn(m.path.length);
  const who = m.pieces.length === 2 ? "জোড়" : "গুটি";
  switch (m.kind) {
    case "out": return "গুটি বের করুন";
    case "single":
    case "jor":
      if (m.to === FINISH) return `⬆ ${who} উঠান (খেলা শেষ)`;
      if (m.from >= HOME_FIRST) return `⬆ ${who} উপরে · ${n} ঘর`;
      return m.kind === "jor" ? `জোড় চালুন · ${n} ঘর` : `একক গুটি · ${n} ঘর`;
    case "kajano": return `⬇ ${who} কাজান · ${n} ঘর নিচে`;
    case "skip": return "কিছু না করে দান শেষ করুন";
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

export function Room({ room, me, send, coins, friends = [] }: Props) {
  const [invited, setInvited] = useState<Set<string>>(new Set());
  const g = room.game;
  const [selected, setSelected] = useState<number | null>(null);
  const [rolling, setRolling] = useState(false);
  const [rollSeat, setRollSeat] = useState<number | null>(null);
  const [copied, setCopied] = useState(false);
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
  const colors = seatColors(room.settings.seats);
  const s = room.settings;
  const settingsText = `${s.mode === "team" ? "জোড়ায় (২ বনাম ২)" : `একক · ${bn(s.seats)} জন`} · ${RULES_NAME[s.rules]} · ${bn(s.pieces)}টা গুটি`
    + (room.entryFee ? ` · 🪙 ${bn(room.entryFee)}` : "");
  const coinChip = coins !== null && <span className="coin-badge">🪙 {bn(coins)}</span>;

  // ---------- waiting room / result ----------
  if (!g || g.phase === "over") {
    const full = room.seats.every(Boolean);
    const winners = g?.winners.map((i) => g.seats[i].name).join(" ও ");
    const copy = () => { navigator.clipboard?.writeText(room.code); setCopied(true); setTimeout(() => setCopied(false), 1500); };
    return (
      <main className="screen">
        <div className="topbar">
          <button className="icon-btn" onClick={() => send({ type: "leaveRoom" })} aria-label="বের হন">✕</button>
          <span className="chip">{settingsText}</span>
          {coinChip}
        </div>
        {g && (
          <div className="winner-card">
            <div className="trophy">🏆</div>
            <div className="winner-name">{winners}</div>
            <div className="muted">জিতেছে!</div>
            {room.prizes && room.prizes.length > 0 && (
              <div className="prizes">
                {room.prizes.map((p) => <span key={p.seat} className="prize">{g.seats[p.seat].name} <b>+🪙 {bn(p.amount)}</b></span>)}
              </div>
            )}
          </div>
        )}
        {room.entryFee > 0 && (
          <div className="fee-card">
            <b>🪙 Entry fee {bn(room.entryFee)} coin</b>
            <span className="small">{prizeText(room.entryFee, s)} · ১০% বোর্ড ফি · শুধু মানুষ খেলবে</span>
          </div>
        )}
        <div className="ticket" onClick={copy}>
          <span className="muted small">{room.visibility === "public" ? "🌐 পাবলিক রুম" : "🔒 প্রাইভেট রুম"} · রুম কোড · চাপলে কপি হবে</span>
          <span className="code">{room.code}</span>
          <span className="small">{copied ? "✓ কপি হয়েছে" : "বন্ধুকে এই কোড পাঠান"}</span>
        </div>
        <div className="seat-grid">
          {room.seats.map((seat, i) => (
            <div key={i} className={`seat-card ${seat ? "" : "empty"}`} style={{ ["--c" as string]: COLORS[colors[i]] }}>
              {seat ? <Avatar id={seat.playerId} name={seat.name} color={colors[i]} size={56} /> : <span className="avatar empty-av">?</span>}
              <span className="seat-name">{seat ? seat.name : "অপেক্ষা…"}{seat?.bot && " 🤖"}</span>
              <span className="muted small">
                {seat?.playerId === me ? "আপনি" : seat?.playerId === room.hostId ? "host" : COLOR_NAMES[colors[i]]}
                {s.mode === "team" && ` · দল ${i % 2 === 0 ? "ক" : "খ"}`}
              </span>
            </div>
          ))}
        </div>
        {!full && friends.some((f) => f.status === "friend" && f.online) && (
          <div className="glass-card list-card">
            <b>👥 অনলাইন বন্ধুদের ডাকুন</b>
            {friends.filter((f) => f.status === "friend" && f.online && !room.seats.some((x) => x?.playerId === f.id)).map((f) => (
              <div key={f.id} className="person-row">
                <span className="person-info"><b>{f.name}</b></span>
                <button className="btn primary small-btn" disabled={invited.has(f.id)}
                  onClick={() => { send({ type: "invite", to: f.id }); setInvited((s) => new Set(s).add(f.id)); }}>
                  {invited.has(f.id) ? "ডাকা হয়েছে ✓" : "ডাকুন"}
                </button>
              </div>
            ))}
          </div>
        )}
        {isHost ? (
          <div className="stack">
            {!full && room.entryFee === 0 && <button className="btn glass" onClick={() => send({ type: "addBot" })}>🤖 Bot যোগ করুন</button>}
            <button className="btn primary big" disabled={!full} onClick={() => send({ type: "startGame" })}>
              {g ? `আবার খেলুন${room.rematchFee ? ` · 🪙 ${bn(room.rematchFee)}` : ""}` : "খেলা শুরু করুন"}
            </button>
          </div>
        ) : <p className="muted center">Host খেলা শুরু করার অপেক্ষায়…</p>}
      </main>
    );
  }

  // ---------- playing ----------
  const mySeat = g.seats.findIndex((x) => x.playerId === me);
  const myTurn = g.turn === mySeat;
  const current = g.seats[g.turn];
  const myMoves = myTurn && g.phase === "move" && !rolling ? g.moves : [];
  const movable = new Set(myMoves.flatMap((m) => m.pieces));
  const choices = selected !== null ? myMoves.filter((m) => m.pieces.includes(selected)) : [];
  const extra = myMoves.filter((m) => m.kind === "skip");
  const fraction = room.deadline ? Math.max(0, (room.deadline - Date.now()) / 30000) : null;
  const throwerSeat = rolling && rollSeat !== null ? rollSeat : g.turn;
  const throwerColor = g.seats[throwerSeat].color;
  const canRoll = myTurn && g.phase === "roll" && !rolling;

  const onPiece = (id: number) => {
    const ms = myMoves.filter((m) => m.pieces.includes(id));
    if (ms.length === 1) send({ type: "move", moveId: ms[0].id });
    else setSelected(id);
  };
  // turn the board so my own corner is always bottom-left (corners: 0 TL, 1 TR, 2 BR, 3 BL)
  const turns = mySeat >= 0 ? (3 - g.seats[mySeat].color + 4) % 4 : 0;
  const at = (corner: number) => panel((corner - turns + 4) % 4);
  const roll = () => { setRolling(true); setRollSeat(g.turn); send({ type: "roll" }); };

  const panel = (color: number) => {
    const i = g.seats.findIndex((x) => x.color === color);
    if (i < 0) return <div className="panel ghost-panel" />;
    const seat: Seat = g.seats[i];
    const turn = i === g.turn;
    return (
      <div className={`panel ${turn ? "turn" : ""} ${seat.removed ? "out" : ""}`} style={{ ["--c" as string]: COLORS[color] }}>
        <Avatar id={seat.playerId} name={seat.name} color={color} ring={turn ? fraction ?? 1 : null} />
        <div className="panel-text">
          <b>{seat.name}{seat.bot && " 🤖"}</b>
          <span className="small muted nowrap">{i === mySeat ? "আপনি" : seat.removed ? "বাদ" : COLOR_NAMES[color]}{s.rules === "family" ? ` · কাজানো ${bn(seat.kajanoLeft)}` : ""}</span>
        </div>
        <span className="dice-slot" data-dice-anchor={color} />
      </div>
    );
  };

  const status = rolling ? "ছক্কা ঘুরছে…"
    : myTurn && g.phase === "roll" ? "👆 ছক্কা টেনে ছুঁড়ে দিন, বা চাপুন"
    : myTurn && g.phase === "move" ? (choices.length > 1 ? "কীভাবে চালবেন?" : "যে গুটি চালতে চান সেটায় চাপুন")
    : `${current.name}-এর দান`;

  return (
    <main className="screen game-screen">
      <div className="topbar">
        <button className="icon-btn" onClick={() => { if (confirm(room.entryFee ? "খেলা ছেড়ে দিলে আপনি বাদ পড়বেন আর entry fee ফেরত পাবেন না। নিশ্চিত?" : "খেলা ছেড়ে দিলে আপনি বাদ পড়বেন। নিশ্চিত?")) send({ type: "leaveRoom" }); }} aria-label="খেলা ছেড়ে দিন">✕</button>
        <span className="chip">{settingsText}</span>
        {coinChip}
      </div>
      <div className="table">
        <div className="panels">{at(0)}{at(1)}</div>
        <div className="board-wrap" ref={boardRef}>
          <Board game={g} movable={movable} selected={selected} onPiece={onPiece} rotation={turns} />
        </div>
        <div className="panels">{at(3)}{at(2)}</div>
        <DiceThrow rollsKey={g.rolls} value={g.dice} throwerColor={throwerColor} board={boardRef} color={COLORS[throwerColor]}
          canThrow={canRoll} onThrow={roll} onSettled={() => { setRolling(false); setRollSeat(null); }} />
      </div>

      <div className="status-bar">
        <b>{status}</b>
        {!rolling && eventText(g, g.event) && <span className="event">{eventText(g, g.event)}</span>}
      </div>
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
