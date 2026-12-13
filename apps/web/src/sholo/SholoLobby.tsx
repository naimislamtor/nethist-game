// ষোলো গুটি: make a room (anyone can join, or code only) or join with a code.
import { useState } from "react";
import { SHOLO_CLOCK, type ClientMessage, type PublicSholo } from "@game/shared";
import { bn } from "../bn";

type Props = { send: (m: ClientMessage) => void; publicSholo: PublicSholo[]; onBack: () => void };

export function SholoLobby({ send, publicSholo, onBack }: Props) {
  const [code, setCode] = useState("");
  const mins = SHOLO_CLOCK.baseMs / 60000, inc = SHOLO_CLOCK.incrementMs / 1000;
  return (
    <div className="stack page">
      <div className="page-head">
        <button className="icon-btn" onClick={onBack} aria-label="ফিরে যান">←</button>
        <h1>⚫ ষোলো গুটি</h1>
      </div>
      <section className="glass-card chess-intro">
        <span className="clock-badge">⏱ {bn(mins)} মিনিট + {bn(inc)} সেকেন্ড</span>
        <p className="small muted">
          প্রত্যেকের ১৬টা গুটি। দাগ ধরে এক ঘর চলুন, অথবা পাশের শত্রু গুটির ওপর দিয়ে লাফিয়ে খেয়ে ফেলুন। একবার খাওয়ার পর আরো খাওয়া গেলে একই গুটি দিয়ে চালিয়ে যেতে পারবেন। সব গুটি খেয়ে ফেললে বা প্রতিপক্ষ আর চাল দিতে না পারলে জয়।
        </p>
        <button className="btn primary big" onClick={() => send({ type: "sholoCreate", visibility: "public" })}>🌐 নতুন খেলা (সবার জন্য খোলা)</button>
        <button className="btn glass" onClick={() => send({ type: "sholoCreate", visibility: "private" })}>🔒 বন্ধুর সাথে (কোড দিয়ে)</button>
        <form className="join" onSubmit={(e) => { e.preventDefault(); if (code.trim().length === 5) send({ type: "sholoJoin", code: code.trim().toUpperCase() }); }}>
          <input className="code-input" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} maxLength={5} placeholder="রুম কোড" />
          <button className="btn glass">ঢুকুন →</button>
        </form>
      </section>
      <h2 className="section-title">খোলা খেলা</h2>
      {publicSholo.length === 0 ? (
        <div className="empty-card">এখন কেউ অপেক্ষা করছে না। নতুন খেলা বানান, কেউ এসে যোগ দেবে!</div>
      ) : (
        <div className="stack">
          {publicSholo.map((r) => (
            <div key={r.code} className="room-row">
              <span className="room-info"><b>{r.host}</b><span className="small muted">⏱ {bn(mins)}+{bn(inc)} · প্রতিপক্ষ খুঁজছে</span></span>
              <button className="btn primary small-btn" onClick={() => send({ type: "sholoJoin", code: r.code })}>খেলুন</button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
