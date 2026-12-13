// Chess: make a room (anyone can join, or code only) or join with a code.
import { useState } from "react";
import { CHESS_CLOCK, type ClientMessage, type PublicChess } from "@game/shared";
import { bn } from "../bn";

type Props = { send: (m: ClientMessage) => void; publicChess: PublicChess[]; onBack: () => void };

export function ChessLobby({ send, publicChess, onBack }: Props) {
  const [code, setCode] = useState("");
  const mins = CHESS_CLOCK.baseMs / 60000, inc = CHESS_CLOCK.incrementMs / 1000;
  return (
    <div className="stack page">
      <div className="page-head">
        <button className="icon-btn" onClick={onBack} aria-label="ফিরে যান">←</button>
        <h1>♞ দাবা</h1>
      </div>
      <section className="glass-card chess-intro">
        <span className="clock-badge">⏱ {bn(mins)} মিনিট + {bn(inc)} সেকেন্ড</span>
        <p className="small muted">আন্তর্জাতিক নিয়ম। প্রত্যেকে {bn(mins)} মিনিট পাবেন, প্রতি চালের পর {bn(inc)} সেকেন্ড যোগ হবে।</p>
        <button className="btn primary big" onClick={() => send({ type: "chessCreate", visibility: "public" })}>🌐 নতুন খেলা (সবার জন্য খোলা)</button>
        <button className="btn glass" onClick={() => send({ type: "chessCreate", visibility: "private" })}>🔒 বন্ধুর সাথে (কোড দিয়ে)</button>
        <form className="join" onSubmit={(e) => { e.preventDefault(); if (code.trim().length === 5) send({ type: "chessJoin", code: code.trim().toUpperCase() }); }}>
          <input className="code-input" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} maxLength={5} placeholder="রুম কোড" />
          <button className="btn glass">ঢুকুন →</button>
        </form>
      </section>
      <h2 className="section-title">খোলা খেলা</h2>
      {publicChess.length === 0 ? (
        <div className="empty-card">এখন কেউ অপেক্ষা করছে না। নতুন খেলা বানান, কেউ এসে যোগ দেবে! ♟</div>
      ) : (
        <div className="stack">
          {publicChess.map((r) => (
            <div key={r.code} className="room-row">
              <span className="room-info"><b>{r.host}</b><span className="small muted">⏱ {bn(mins)}+{bn(inc)} · প্রতিপক্ষ খুঁজছে</span></span>
              <button className="btn primary small-btn" onClick={() => send({ type: "chessJoin", code: r.code })}>খেলুন</button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
