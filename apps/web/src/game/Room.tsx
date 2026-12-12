import { useEffect, useState } from "react";
import { COLOR_NAMES, seatColors, type ClientMessage, type GameEvent, type GameState, type Move, type RoomView } from "@game/shared";
import { Board, COLORS } from "./Board";

type Props = { room: RoomView; me: string; send: (m: ClientMessage) => void };

const DICE = ["", "⚀", "⚁", "⚂", "⚃", "⚄", "⚅"];
const RULES_NAME = { standard: "Standard", family: "Family" };

function eventText(g: GameState, e: GameEvent | null): string {
  if (!e) return "";
  const name = "seat" in e ? g.seats[e.seat]?.name : "";
  switch (e.type) {
    case "rolled": return `${name} ${e.dice} পেয়েছে${e.noMoves ? ", চাল নেই" : ""}`;
    case "threeSixes": return `${name} তিনবার ছক্কা পেয়েছে, দান বাতিল!`;
    case "moved":
      if (e.kind === "skip") return `${name} কাজায়নি`;
      if (e.kind === "kajano") return `${name} একটা গুটি কাজিয়েছে, শুরু থেকে আবার!`;
      if (e.cuts) return `${name} গুটি কেটেছে! আবার দান`;
      if (e.finished) return `${name}-এর গুটি ঘরে পৌঁছেছে!`;
      return "";
    case "removed": return `${name} খেলা থেকে বাদ পড়েছে`;
    default: return "";
  }
}

function moveLabel(m: Move): string {
  switch (m.kind) {
    case "out": return "গুটি বের করুন";
    case "single": return m.to === 56 ? "একক গুটি ঘরে নিন" : `একক গুটি ${m.to - m.from} ঘর`;
    case "jor": return m.to === 56 ? "জোড় ঘরে নিন" : `জোড় চালুন (${m.to - m.from} ঘর)`;
    case "kajano": return "কাজান (শুরু থেকে আবার)";
    case "skip": return "কাজাবেন না";
  }
}

export function Room({ room, me, send }: Props) {
  const g = room.game;
  const [selected, setSelected] = useState<number | null>(null);
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 500); return () => clearInterval(t); }, []);
  useEffect(() => setSelected(null), [g?.counter, g?.phase, g?.turn]);

  const isHost = room.hostId === me;
  const colors = seatColors(room.settings.seats);
  const s = room.settings;
  const settingsText = `${s.mode === "team" ? "জোড়ায় খেলা (২ বনাম ২)" : `একক খেলা, ${s.seats} জন`} · ${RULES_NAME[s.rules]} নিয়ম · ${s.pieces}টা গুটি`;

  // ---------- waiting room ----------
  if (!g || g.phase === "over") {
    const full = room.seats.every(Boolean);
    const winners = g?.winners.map((i) => g.seats[i].name).join(" ও ");
    return (
      <main className="card">
        {g && <div className="winner">🏆 {winners} জিতেছে!</div>}
        <div className="room-code">রুম কোড <b>{room.code}</b></div>
        <p className="muted center">বন্ধুকে এই কোড দিন, সে "কোড দিয়ে ঢুকুন"-এ লিখলে আপনার রুমে আসবে।</p>
        <p className="center">{settingsText}</p>
        <ul className="seats">
          {room.seats.map((seat, i) => (
            <li key={i}>
              <span className="swatch" style={{ background: COLORS[colors[i]] }} />
              {seat ? <>{seat.name}{seat.bot && " 🤖"}{seat.playerId === room.hostId && " (host)"}{seat.playerId === me && " (আপনি)"}</> : <span className="muted">খালি…</span>}
              {s.mode === "team" && <span className="muted team">দল {i % 2 === 0 ? "ক" : "খ"}</span>}
            </li>
          ))}
        </ul>
        {isHost ? (
          <div className="stack">
            {!full && <button className="ghost" onClick={() => send({ type: "addBot" })}>🤖 Bot যোগ করুন</button>}
            <button className="big" disabled={!full} onClick={() => send({ type: "startGame" })}>{g ? "আবার খেলুন" : "খেলা শুরু করুন"}</button>
          </div>
        ) : <p className="muted center">Host খেলা শুরু করার অপেক্ষায়…</p>}
        <button className="link" onClick={() => send({ type: "leaveRoom" })}>← রুম থেকে বের হন</button>
      </main>
    );
  }

  // ---------- playing ----------
  const mySeat = g.seats.findIndex((x) => x.playerId === me);
  const myTurn = g.turn === mySeat;
  const current = g.seats[g.turn];
  const secondsLeft = room.deadline ? Math.max(0, Math.ceil((room.deadline - Date.now()) / 1000)) : null;
  const myMoves = myTurn && g.phase === "move" ? g.moves : [];
  const movable = new Set(myMoves.flatMap((m) => m.pieces));
  const choices = selected !== null ? myMoves.filter((m) => m.pieces.includes(selected)) : [];
  const extra = myMoves.filter((m) => m.kind === "skip");

  const onPiece = (id: number) => {
    const ms = myMoves.filter((m) => m.pieces.includes(id));
    if (ms.length === 1) send({ type: "move", moveId: ms[0].id });
    else setSelected(id);
  };

  return (
    <main className="card game">
      <div className="players">
        {g.seats.map((seat, i) => (
          <div key={i} className={`player ${i === g.turn ? "turn" : ""} ${seat.removed ? "out" : ""}`} style={{ borderColor: COLORS[seat.color] }}>
            <span className="swatch" style={{ background: COLORS[seat.color] }} />
            <span className="pname">{seat.name}{seat.bot && " 🤖"}{i === mySeat && " (আপনি)"}</span>
            {s.rules === "family" && <span className="muted small">কাজানো বাকি {seat.kajanoLeft}</span>}
          </div>
        ))}
      </div>

      <Board game={g} movable={movable} selected={selected} onPiece={onPiece} />

      <div className="turnbar">
        <span className="dice" style={{ color: COLORS[current.color] }}>{g.dice ? DICE[g.dice] : "🎲"}</span>
        <div className="turninfo">
          <b>{myTurn ? "আপনার দান" : `${current.name}-এর দান`}</b>
          <span className="muted small">{eventText(g, g.event)}</span>
        </div>
        {secondsLeft !== null && <span className={`timer ${secondsLeft <= 10 ? "low" : ""}`}>{secondsLeft}s</span>}
      </div>

      {myTurn && g.phase === "roll" && <button className="big" onClick={() => send({ type: "roll" })}>🎲 ছক্কা চালুন</button>}
      {myTurn && g.phase === "move" && (
        <div className="stack">
          {choices.length === 0 && extra.length === 0 && <p className="muted center">যে গুটি চালতে চান সেটায় চাপুন</p>}
          {choices.length > 1 && choices.map((m) => <button key={m.id} onClick={() => send({ type: "move", moveId: m.id })}>{moveLabel(m)}</button>)}
          {extra.map((m) => <button key={m.id} className="ghost" onClick={() => send({ type: "move", moveId: m.id })}>{moveLabel(m)}</button>)}
        </div>
      )}
      <p className="muted small center">{settingsText} · আপনার রং {mySeat >= 0 ? COLOR_NAMES[g.seats[mySeat].color] : "-"}</p>
      <button className="link" onClick={() => { if (confirm("খেলা ছেড়ে দিলে আপনি বাদ পড়বেন। নিশ্চিত?")) send({ type: "leaveRoom" }); }}>← খেলা ছেড়ে দিন</button>
    </main>
  );
}
