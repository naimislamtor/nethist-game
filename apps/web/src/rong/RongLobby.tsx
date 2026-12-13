// Rongberong: make a room (anyone can join, or code only) or join with a code.
import { useState } from "react";
import { RONG_MAX_PLAYERS, type ClientMessage, type PublicRong } from "@game/shared";
import { bn } from "../bn";
import { Card } from "./Card";
import { t } from "../i18n";

type Props = { send: (m: ClientMessage) => void; publicRong: PublicRong[]; onBack: () => void };

export function RongLobby({ send, publicRong, onBack }: Props) {
  const [code, setCode] = useState("");
  return (
    <div className="stack page">
      <div className="page-head">
        <button className="icon-btn" onClick={onBack} aria-label={t("Back")}>←</button>
        <h1>🎴 {t("Rongberong")}</h1>
      </div>
      <section className="glass-card chess-intro rong-intro">
        <div className="rong-fan" aria-hidden>
          <Card card={{ id: 1, c: "r", v: "7" }} small />
          <Card card={{ id: 2, c: "y", v: "skip" }} small />
          <Card card={{ id: 3, c: "w", v: "w4" }} small />
          <Card card={{ id: 4, c: "g", v: "rev" }} small />
          <Card card={{ id: 5, c: "b", v: "d2" }} small />
        </div>
        <span className="clock-badge">👥 {t("2 to {n} players · 20 seconds a turn", { n: RONG_MAX_PLAYERS })}</span>
        <p className="small muted">
          {t("Play a card that matches the top card's colour or number. ⊘ skips, ⇄ reverses, +2 and +4 make the next player draw, ★ wild lets you pick the colour. Down to one card? Call “One!” — if someone catches you first, you draw 2. First to empty their hand wins!")}
        </p>
        <button className="btn primary big" onClick={() => send({ type: "rongCreate", visibility: "public" })}>{t("🌐 New game (open to all)")}</button>
        <button className="btn glass" onClick={() => send({ type: "rongCreate", visibility: "private" })}>{t("🔒 With friends (code)")}</button>
        <form className="join" onSubmit={(e) => { e.preventDefault(); if (code.trim().length === 5) send({ type: "rongJoin", code: code.trim().toUpperCase() }); }}>
          <input className="code-input" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} maxLength={5} placeholder={t("Room code")} />
          <button className="btn glass">{t("Join →")}</button>
        </form>
      </section>
      <h2 className="section-title">{t("Open games")}</h2>
      {publicRong.length === 0 ? (
        <div className="empty-card">{t("No one is waiting right now. Start a new game and others will join! 🎴")}</div>
      ) : (
        <div className="stack">
          {publicRong.map((r) => (
            <div key={r.code} className="room-row">
              <span className="room-info"><b>{r.host}</b><span className="small muted">👥 {t("{n}/{max} players", { n: r.players, max: RONG_MAX_PLAYERS })}</span></span>
              <button className="btn primary small-btn" onClick={() => send({ type: "rongJoin", code: r.code })}>{t("Play")}</button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
