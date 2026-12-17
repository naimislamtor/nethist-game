// Who is Spy lobby: quick match, make a room (10 coins), my saved rooms, join by code, open rooms.
import { useEffect, useState } from "react";
import {
  SPY_MAX_PLAYERS, SPY_MAX_ROOMS, SPY_MIN_PLAYERS, SPY_NAME_MAX, SPY_PASSWORD_MAX, SPY_ROOM_FEE,
  type ClientMessage, type MySpyRoom, type PublicSpy, type SpyMode,
} from "@game/shared";
import { bn } from "../bn";
import { t } from "../i18n";

type Props = { send: (m: ClientMessage) => void; publicSpy: PublicSpy[]; mine: MySpyRoom[]; guest: boolean; coins: number | null; onBack: () => void };

export function SpyRules() {
  return (
    <ol className="spy-steps small">
      <li>{t("Everyone gets a secret word. The spy gets a different but similar word — and doesn't know they're the spy!")}</li>
      <li>{t("Take turns describing your word by voice (or a short typed clue), without saying it. Tap DONE when you finish.")}</li>
      <li>{t("Vote for who you think the spy is. Most votes is out.")}</li>
      <li>{t("Catch every spy to win. Spies win if they last until they're as many as everyone else.")}</li>
    </ol>
  );
}

export function SpyLobby({ send, publicSpy, mine, guest, coins, onBack }: Props) {
  const [code, setCode] = useState("");
  const [making, setMaking] = useState(false);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { send({ type: "spyMine" }); }, []);
  const owned = mine.filter((r) => r.owner).length;
  return (
    <div className="stack page spy-lobby">
      <div className="page-head">
        <button className="icon-btn" onClick={onBack} aria-label={t("Back")}>←</button>
        <h1>🕵️ Who is Spy</h1>
      </div>
      <section className="spy-hero-card">
        <div className="spy-hero" aria-hidden>
          <span className="spy-hat">🕵️</span>
          <span className="spy-word w1">{t("Tea")}</span>
          <span className="spy-word w2">{t("Coffee")}</span>
        </div>
        <span className="clock-badge">👥 {t("{a} to {b} players · 30 seconds a turn", { a: bn(SPY_MIN_PLAYERS), b: bn(SPY_MAX_PLAYERS) })}</span>
        <SpyRules />
        <button className="btn primary big quick-btn" onClick={() => send({ type: "spyQuick" })}>⚡ {t("Quick match")}</button>
        <button className="btn glass" disabled={guest} onClick={() => setMaking(true)}>
          ➕ {t("Create a room")} · 🪙 {bn(SPY_ROOM_FEE)}
        </button>
        {guest && <span className="small muted">{t("Log in to make your own room.")}</span>}
        <form className="join" onSubmit={(e) => { e.preventDefault(); if (code.trim().length === 5) send({ type: "spyJoin", code: code.trim().toUpperCase() }); }}>
          <input className="code-input" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} maxLength={5} placeholder={t("Room code")} />
          <button className="btn glass">{t("Join →")}</button>
        </form>
      </section>

      {mine.length > 0 && (
        <>
          <h2 className="section-title">{t("My rooms")} <span className="small muted">{bn(owned)}/{bn(SPY_MAX_ROOMS)}</span></h2>
          <div className="stack">
            {mine.map((r) => (
              <div key={r.code} className="room-row">
                <span className="room-info">
                  <b>{r.name} {r.locked ? "🔒" : ""}</b>
                  <span className="small muted">
                    {r.code} · {r.visibility === "public" ? t("Public") : t("Private")} · {r.mode === "blank" ? t("Blank") : t("Classic")} · {t("{n} seats", { n: bn(r.size) })}
                    {r.inside > 0 ? ` · 🟢 ${t("{n} inside", { n: bn(r.inside) })}` : ""}{r.owner ? "" : ` · ${t("Admin")}`}
                  </span>
                </span>
                <button className="btn primary small-btn" onClick={() => send({ type: "spyJoin", code: r.code })}>{t("Open")}</button>
                {r.owner && <button className="btn glass small-btn" onClick={() => { if (confirm(t("Delete “{name}”? This can't be undone.", { name: r.name }))) send({ type: "spyDelete", code: r.code }); }} aria-label={t("Delete")}>🗑️</button>}
              </div>
            ))}
          </div>
        </>
      )}

      <h2 className="section-title">{t("Open rooms")}</h2>
      {publicSpy.length === 0 ? (
        <div className="empty-card">{t("No one is waiting right now. Tap Quick match and others will join! 🕵️")}</div>
      ) : (
        <div className="stack">
          {publicSpy.map((r) => (
            <div key={r.code} className="room-row">
              <span className="room-info">
                <b>{r.name} {r.locked ? "🔒" : ""}</b>
                <span className="small muted">👑 {r.host} · 👥 {bn(r.players)}/{bn(r.size)} · {r.mode === "blank" ? t("Blank") : t("Classic")}{r.playing ? ` · ${t("Playing")}` : ""}</span>
              </span>
              <button className="btn primary small-btn" onClick={() => send({ type: "spyJoin", code: r.code })}>{r.playing || r.players >= r.size ? t("Watch") : t("Play")}</button>
            </div>
          ))}
        </div>
      )}
      {making && <CreateSheet send={send} coins={coins} onClose={() => setMaking(false)} />}
    </div>
  );
}

function CreateSheet({ send, coins, onClose }: { send: (m: ClientMessage) => void; coins: number | null; onClose: () => void }) {
  const [name, setName] = useState("");
  const [visibility, setVisibility] = useState<"public" | "private">("public");
  const [lock, setLock] = useState(false);
  const [password, setPassword] = useState("");
  const [mode, setMode] = useState<SpyMode>("classic");
  const [size, setSize] = useState(6);
  const short = coins !== null && coins < SPY_ROOM_FEE;
  return (
    <div className="sheet-backdrop sp-backdrop" onClick={onClose}>
      <div className="sp-sheet light" onClick={(e) => e.stopPropagation()}>
        <button className="sp-sheet-x" onClick={onClose} aria-label={t("Close")}>✕</button>
        <h3>➕ {t("Create a room")}</h3>
        <p className="small muted">{t("Your room is saved: open it again any time, choose admins, and remove anyone who misbehaves.")}</p>
        <label className="sp-field">{t("Room name")}<input value={name} maxLength={SPY_NAME_MAX} onChange={(e) => setName(e.target.value)} placeholder={t("e.g. Friday adda")} /></label>
        <div className="sp-field">{t("Who can come in")}
          <div className="seg">
            <button className={visibility === "public" ? "on" : ""} onClick={() => setVisibility("public")}>🌐 {t("Public")}</button>
            <button className={visibility === "private" ? "on" : ""} onClick={() => setVisibility("private")}>🔒 {t("Private (invite only)")}</button>
          </div>
          <span className="small muted">{visibility === "public" ? t("Anyone can find it and come in.") : t("Only people you invite can come in.")}</span>
        </div>
        <div className="sp-field">
          <label className="sp-check"><input type="checkbox" checked={lock} onChange={(e) => setLock(e.target.checked)} /> {t("Password lock")}</label>
          {lock && <input value={password} maxLength={SPY_PASSWORD_MAX} onChange={(e) => setPassword(e.target.value)} placeholder={t("Password")} />}
        </div>
        <div className="sp-field">{t("Mode")}
          <div className="seg">
            <button className={mode === "classic" ? "on" : ""} onClick={() => setMode("classic")}>{t("Classic")}</button>
            <button className={mode === "blank" ? "on" : ""} onClick={() => setMode("blank")}>{t("Blank")}</button>
          </div>
          <span className="small muted">{mode === "classic" ? t("The spy gets a similar word and doesn't know they're the spy.") : t("The spy gets no word, but knows they're the spy.")}</span>
        </div>
        <div className="sp-field">{t("Players")}
          <div className="seg">
            {Array.from({ length: SPY_MAX_PLAYERS - SPY_MIN_PLAYERS + 1 }, (_, i) => SPY_MIN_PLAYERS + i).map((n) => (
              <button key={n} className={size === n ? "on" : ""} onClick={() => setSize(n)}>{bn(n)}</button>
            ))}
          </div>
        </div>
        <button className="btn primary big" disabled={short || (lock && !password.trim())}
          onClick={() => { send({ type: "spyCreate", name: name.trim(), visibility, password: lock ? password.trim() : "", mode, size }); onClose(); }}>
          {t("Create for {n} coins", { n: bn(SPY_ROOM_FEE) })}
        </button>
        {short && <span className="small muted">{t("You need {n} coins.", { n: bn(SPY_ROOM_FEE) })}</span>}
      </div>
    </div>
  );
}

/** Asks for a locked room's password. */
export function SpyPassword({ room, onJoin, onClose }: { room: { code: string; name: string }; onJoin: (password: string) => void; onClose: () => void }) {
  const [pw, setPw] = useState("");
  return (
    <div className="sheet-backdrop sp-backdrop" onClick={onClose}>
      <form className="sp-sheet light sp-pw" onClick={(e) => e.stopPropagation()} onSubmit={(e) => { e.preventDefault(); if (pw.trim()) onJoin(pw.trim()); }}>
        <button type="button" className="sp-sheet-x" onClick={onClose} aria-label={t("Close")}>✕</button>
        <h3>🔒 {room.name}</h3>
        <p className="small muted">{t("This room is locked. Enter its password to come in.")}</p>
        <input value={pw} autoFocus maxLength={SPY_PASSWORD_MAX} onChange={(e) => setPw(e.target.value)} placeholder={t("Password")} />
        <button className="btn primary big" disabled={!pw.trim()}>{t("Join →")}</button>
      </form>
    </div>
  );
}
