// Sholo Guti: make a room (anyone can join, or code only) or join with a code.
import { useState } from "react";
import { SHOLO_CLOCK, type ClientMessage, type PublicSholo } from "@game/shared";
import { bn } from "../bn";
import { t } from "../i18n";

type Props = { send: (m: ClientMessage) => void; publicSholo: PublicSholo[]; onBack: () => void };

export function SholoLobby({ send, publicSholo, onBack }: Props) {
  const [code, setCode] = useState("");
  const mins = SHOLO_CLOCK.baseMs / 60000, inc = SHOLO_CLOCK.incrementMs / 1000;
  return (
    <div className="stack page">
      <div className="page-head">
        <button className="icon-btn" onClick={onBack} aria-label={t("Back")}>←</button>
        <h1>⚫ {t("Sholo Guti")}</h1>
      </div>
      <section className="glass-card chess-intro">
        <span className="clock-badge">⏱ {t("{m} min + {s} sec", { m: mins, s: inc })}</span>
        <p className="small muted">
          {t("Each player has 16 pieces. Move one step along a line, or jump over an enemy piece next to you to capture it. After a capture you can keep jumping with the same piece. Win by capturing every piece or leaving your opponent with no move.")}
        </p>
        <button className="btn primary big" onClick={() => send({ type: "sholoCreate", visibility: "public" })}>{t("🌐 New game (open to all)")}</button>
        <button className="btn glass" onClick={() => send({ type: "sholoCreate", visibility: "private" })}>{t("🔒 With a friend (code)")}</button>
        <form className="join" onSubmit={(e) => { e.preventDefault(); if (code.trim().length === 5) send({ type: "sholoJoin", code: code.trim().toUpperCase() }); }}>
          <input className="code-input" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} maxLength={5} placeholder={t("Room code")} />
          <button className="btn glass">{t("Join →")}</button>
        </form>
      </section>
      <h2 className="section-title">{t("Open games")}</h2>
      {publicSholo.length === 0 ? (
        <div className="empty-card">{t("No one is waiting right now. Start a new game and someone will join!")}</div>
      ) : (
        <div className="stack">
          {publicSholo.map((r) => (
            <div key={r.code} className="room-row">
              <span className="room-info"><b>{r.host}</b><span className="small muted">⏱ {bn(mins)}+{bn(inc)} · {t("looking for an opponent")}</span></span>
              <button className="btn primary small-btn" onClick={() => send({ type: "sholoJoin", code: r.code })}>{t("Play")}</button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
