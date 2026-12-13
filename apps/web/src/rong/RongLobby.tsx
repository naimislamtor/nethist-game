// রঙবেরঙ: make a room (anyone can join, or code only) or join with a code.
import { useState } from "react";
import { RONG_MAX_PLAYERS, type ClientMessage, type PublicRong } from "@game/shared";
import { bn } from "../bn";
import { Card } from "./Card";

type Props = { send: (m: ClientMessage) => void; publicRong: PublicRong[]; onBack: () => void };

export function RongLobby({ send, publicRong, onBack }: Props) {
  const [code, setCode] = useState("");
  return (
    <div className="stack page">
      <div className="page-head">
        <button className="icon-btn" onClick={onBack} aria-label="ফিরে যান">←</button>
        <h1>🎴 রঙবেরঙ</h1>
      </div>
      <section className="glass-card chess-intro rong-intro">
        <div className="rong-fan" aria-hidden>
          <Card card={{ id: 1, c: "r", v: "7" }} small />
          <Card card={{ id: 2, c: "y", v: "skip" }} small />
          <Card card={{ id: 3, c: "w", v: "w4" }} small />
          <Card card={{ id: 4, c: "g", v: "rev" }} small />
          <Card card={{ id: 5, c: "b", v: "d2" }} small />
        </div>
        <span className="clock-badge">👥 ২ থেকে {bn(RONG_MAX_PLAYERS)} জন · প্রতি চালে ২০ সেকেন্ড</span>
        <p className="small muted">
          ওপরের কার্ডের সাথে রং বা নম্বর মিলিয়ে কার্ড দিন। ⊘ স্কিপ, ⇄ উল্টো দিক, +২ আর +৪ পরের জনকে কার্ড তোলায়, ★ জাদু কার্ডে নিজের পছন্দের রং। হাতে একটা কার্ড থাকলে "এক!" বলুন, না বললে অন্যরা ধরে ফেললে ২টা কার্ড তুলতে হবে। আগে যার হাত খালি, সে জিতবে!
        </p>
        <button className="btn primary big" onClick={() => send({ type: "rongCreate", visibility: "public" })}>🌐 নতুন খেলা (সবার জন্য খোলা)</button>
        <button className="btn glass" onClick={() => send({ type: "rongCreate", visibility: "private" })}>🔒 বন্ধুদের সাথে (কোড দিয়ে)</button>
        <form className="join" onSubmit={(e) => { e.preventDefault(); if (code.trim().length === 5) send({ type: "rongJoin", code: code.trim().toUpperCase() }); }}>
          <input className="code-input" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} maxLength={5} placeholder="রুম কোড" />
          <button className="btn glass">ঢুকুন →</button>
        </form>
      </section>
      <h2 className="section-title">খোলা খেলা</h2>
      {publicRong.length === 0 ? (
        <div className="empty-card">এখন কেউ অপেক্ষা করছে না। নতুন খেলা বানান, সবাই এসে যোগ দেবে! 🎴</div>
      ) : (
        <div className="stack">
          {publicRong.map((r) => (
            <div key={r.code} className="room-row">
              <span className="room-info"><b>{r.host}</b><span className="small muted">👥 {bn(r.players)}/{bn(RONG_MAX_PLAYERS)} জন</span></span>
              <button className="btn primary small-btn" onClick={() => send({ type: "rongJoin", code: r.code })}>খেলুন</button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
