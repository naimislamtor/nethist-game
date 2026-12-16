// Who is Spy: make a room (anyone can join, or code only) or join with a code.
import { useState } from "react";
import { SPY_MAX_PLAYERS, SPY_MIN_PLAYERS, type ClientMessage, type PublicSpy } from "@game/shared";
import { t } from "../i18n";

type Props = { send: (m: ClientMessage) => void; publicSpy: PublicSpy[]; onBack: () => void };

export function SpyLobby({ send, publicSpy, onBack }: Props) {
  const [code, setCode] = useState("");
  return (
    <div className="stack page">
      <div className="page-head">
        <button className="icon-btn" onClick={onBack} aria-label={t("Back")}>←</button>
        <h1>🕵️ Who is Spy</h1>
      </div>
      <section className="glass-card chess-intro spy-intro">
        <div className="spy-hero" aria-hidden>
          <span className="spy-hat">🕵️</span>
          <span className="spy-word w1">{t("Tea")}</span>
          <span className="spy-word w2">{t("Coffee")}</span>
        </div>
        <span className="clock-badge">👥 {t("{a} to {b} players · 30 seconds a turn", { a: SPY_MIN_PLAYERS, b: SPY_MAX_PLAYERS })}</span>
        <ol className="spy-steps small">
          <li>{t("Everyone gets a secret word. The spy gets a different but similar word — and doesn't know they're the spy!")}</li>
          <li>{t("Take turns giving a short clue about your word, without saying it.")}</li>
          <li>{t("Vote for who you think the spy is. Most votes is out.")}</li>
          <li>{t("Catch every spy to win. Spies win if they last until they're as many as everyone else.")}</li>
        </ol>
        <button className="btn primary big" onClick={() => send({ type: "spyCreate", visibility: "public" })}>{t("🌐 New game (open to all)")}</button>
        <button className="btn glass" onClick={() => send({ type: "spyCreate", visibility: "private" })}>{t("🔒 With friends (code)")}</button>
        <form className="join" onSubmit={(e) => { e.preventDefault(); if (code.trim().length === 5) send({ type: "spyJoin", code: code.trim().toUpperCase() }); }}>
          <input className="code-input" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} maxLength={5} placeholder={t("Room code")} />
          <button className="btn glass">{t("Join →")}</button>
        </form>
      </section>
      <h2 className="section-title">{t("Open games")}</h2>
      {publicSpy.length === 0 ? (
        <div className="empty-card">{t("No one is waiting right now. Start a new game and others will join! 🕵️")}</div>
      ) : (
        <div className="stack">
          {publicSpy.map((r) => (
            <div key={r.code} className="room-row">
              <span className="room-info"><b>{r.host}</b><span className="small muted">👥 {t("{n}/{max} players", { n: r.players, max: SPY_MAX_PLAYERS })}</span></span>
              <button className="btn primary small-btn" onClick={() => send({ type: "spyJoin", code: r.code })}>{t("Play")}</button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
