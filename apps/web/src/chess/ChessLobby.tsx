// Chess: make a room (anyone can join, or code only) or join with a code.
import { useState } from "react";
import { CHESS_CLOCK, type ClientMessage, type PublicChess } from "@game/shared";
import { bn } from "../bn";
import { t } from "../i18n";

type Props = { send: (m: ClientMessage) => void; publicChess: PublicChess[]; onBack: () => void };

export function ChessLobby({ send, publicChess, onBack }: Props) {
  const [code, setCode] = useState("");
  const mins = CHESS_CLOCK.baseMs / 60000, inc = CHESS_CLOCK.incrementMs / 1000;
  return (
    <div className="stack page">
      <div className="page-head">
        <button className="icon-btn" onClick={onBack} aria-label={t("Back")}>←</button>
        <h1>♞ {t("Chess")}</h1>
      </div>
      <section className="glass-card chess-intro">
        <span className="clock-badge">⏱ {t("{m} min + {s} sec", { m: mins, s: inc })}</span>
        <p className="small muted">{t("International rules. Each player gets {m} minutes, plus {s} seconds after every move.", { m: mins, s: inc })}</p>
        <button className="btn primary big" onClick={() => send({ type: "chessCreate", visibility: "public" })}>{t("🌐 New game (open to all)")}</button>
        <button className="btn glass" onClick={() => send({ type: "chessCreate", visibility: "private" })}>{t("🔒 With a friend (code)")}</button>
        <form className="join" onSubmit={(e) => { e.preventDefault(); if (code.trim().length === 5) send({ type: "chessJoin", code: code.trim().toUpperCase() }); }}>
          <input className="code-input" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} maxLength={5} placeholder={t("Room code")} />
          <button className="btn glass">{t("Join →")}</button>
        </form>
      </section>
      <h2 className="section-title">{t("Open games")}</h2>
      {publicChess.length === 0 ? (
        <div className="empty-card">{t("No one is waiting right now. Start a new game and someone will join! ♟")}</div>
      ) : (
        <div className="stack">
          {publicChess.map((r) => (
            <div key={r.code} className="room-row">
              <span className="room-info"><b>{r.host}</b><span className="small muted">⏱ {bn(mins)}+{bn(inc)} · {t("looking for an opponent")}</span></span>
              <button className="btn primary small-btn" onClick={() => send({ type: "chessJoin", code: r.code })}>{t("Play")}</button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
