// Ludo: make a room (public/private, entry fee) or join one.
import { useState } from "react";
import { ENTRY_FEES, ROOM_FEE, type ClientMessage, type LudoSettings, type PublicRoom } from "@game/shared";
import { bn } from "../bn";
import { prizeText } from "../game/prize";
import { t } from "../i18n";

function Tile({ on, onClick, icon, title, sub }: { on: boolean; onClick: () => void; icon: string; title: string; sub: string }) {
  return (
    <button type="button" className={`tile ${on ? "on" : ""}`} onClick={onClick}>
      <span className="tile-icon">{icon}</span>
      <b>{title}</b>
      <span className="small">{sub}</span>
    </button>
  );
}

type Props = {
  send: (m: ClientMessage) => void;
  publicRooms: PublicRoom[];
  coins: number | null;
  walletOn: boolean;
  onBack: () => void;
};

export function LudoLobby({ send, publicRooms, coins, walletOn, onBack }: Props) {
  const [code, setCode] = useState("");
  const [showNew, setShowNew] = useState(false);
  const [settings, setSettings] = useState<LudoSettings>({ mode: "single", rules: "family", pieces: 6, seats: 2 });
  const [visibility, setVisibility] = useState<"public" | "private">("public");
  const [entryFee, setEntryFee] = useState<(typeof ENTRY_FEES)[number]>(0);

  const set = (patch: Partial<LudoSettings>) => setSettings((s) => {
    const n = { ...s, ...patch };
    if (n.mode === "team") n.seats = 4;
    if (n.rules === "standard") n.pieces = 4;
    return n;
  });

  return (
    <div className="stack page">
      <div className="page-head">
        <button className="icon-btn" onClick={onBack} aria-label={t("Back")}>←</button>
        <h1>🎲 {t("Ludo")}</h1>
      </div>
      <section className="glass-card">
        <h2>{t("Make a room or join with a code")}</h2>
        {!showNew ? (
          <div className="stack">
            <button className="btn primary big" onClick={() => setShowNew(true)}>{t("＋ New game")}</button>
            <form className="join" onSubmit={(e) => { e.preventDefault(); if (code.trim().length === 4) send({ type: "joinRoom", code: code.trim().toUpperCase() }); }}>
              <input className="code-input" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} maxLength={4} placeholder={t("Room code")} />
              <button className="btn glass">{t("Join →")}</button>
            </form>
          </div>
        ) : (
          <div className="stack">
            <label>{t("Game type")}</label>
            <div className="tiles two">
              <Tile on={settings.mode === "single"} onClick={() => set({ mode: "single" })} icon="👤" title={t("Solo")} sub={t("Everyone for themselves")} />
              <Tile on={settings.mode === "team"} onClick={() => set({ mode: "team" })} icon="👥" title={t("Teams")} sub={t("2 vs 2, partners sit opposite")} />
            </div>
            {settings.mode === "single" && (
              <>
                <label>{t("Players")}</label>
                <div className="chips">
                  {([2, 3, 4, 6] as const).map((n) => <button key={n} className={`chip-btn ${settings.seats === n ? "on" : ""}`} onClick={() => set(n === 6 ? { seats: 6, rules: "standard", pieces: 4 } : { seats: n })}>{t("{n} players", { n })}</button>)}
                </div>
              </>
            )}
            <label>{t("Rules")}</label>
            <div className="tiles two">
              <Tile on={settings.rules === "standard"} onClick={() => set({ rules: "standard" })} icon="🎲" title={t("Classic")} sub={t("4 pieces, the usual rules")} />
              <Tile on={settings.rules === "family"} onClick={() => set({ rules: "family", pieces: 6, ...(settings.seats === 6 ? { seats: 4 } : {}) })} icon="👨‍👩‍👧" title={t("Family")} sub={t("Pairs, blocking, 6 pieces")} />
            </div>
            {settings.rules === "family" && (
              <>
                <label>{t("Pieces each")}</label>
                <div className="chips">
                  {([6, 4] as const).map((n) => <button key={n} className={`chip-btn ${settings.pieces === n ? "on" : ""}`} onClick={() => set({ pieces: n })}>{bn(n)}</button>)}
                </div>
              </>
            )}
            <label>{t("Room")}</label>
            <div className="tiles two">
              <Tile on={visibility === "public"} onClick={() => setVisibility("public")} icon="🌐" title={t("Public")} sub={t("Everyone sees it in the lobby · free")} />
              <Tile on={visibility === "private"} onClick={() => setVisibility("private")} icon="🔒" title={t("Private")}
                sub={walletOn ? t("Code only · {n} coins", { n: ROOM_FEE }) : t("Join with code only")} />
            </div>
            <label>Entry fee</label>
            <div className="chips fees">
              {ENTRY_FEES.map((f) => (
                <button key={f} className={`chip-btn ${entryFee === f ? "on" : ""}`} disabled={f > 0 && (!walletOn || coins === null)}
                  onClick={() => setEntryFee(f)}>{f === 0 ? t("Free") : `🪙 ${bn(f)}`}</button>
              ))}
            </div>
            {entryFee > 0 && <p className="small muted">{prizeText(entryFee, settings)} · {t("no bots in coin games")}</p>}
            {walletOn && coins === null && <p className="small muted">{t("Log in for coin games and private rooms")}</p>}
            <button className="btn primary big" disabled={visibility === "private" && walletOn && coins === null}
              onClick={() => send({ type: "createRoom", settings, visibility, entryFee })}>
              {t("Create room")}{visibility === "private" && walletOn ? ` · 🪙 ${bn(ROOM_FEE)}` : ""}
            </button>
            <button className="link" onClick={() => setShowNew(false)}>{t("Cancel")}</button>
          </div>
        )}
      </section>

      <section className="glass-card">
        <h2>{t("🌐 Open rooms")}</h2>
        {publicRooms.length === 0 ? <p className="muted small">{t("No open rooms right now. Make one!")}</p> : (
          <div className="room-list">
            {publicRooms.map((r) => (
              <div key={r.code} className="room-row">
                <div className="room-info">
                  <b>{t("{name}'s room", { name: r.host })}</b>
                  <span className="small muted">
                    {r.settings.mode === "team" ? t("Teams") : t("Solo")} · {r.settings.rules === "family" ? t("Family") : t("Classic")} · {t("{n}/{max} players", { n: r.players, max: r.settings.seats })}
                  </span>
                </div>
                <span className={`fee ${r.entryFee ? "" : "free"}`}>{r.entryFee ? `🪙 ${bn(r.entryFee)}` : t("Free")}</span>
                <button className="btn glass small-btn" disabled={r.playing || r.players >= r.settings.seats}
                  onClick={() => send({ type: "joinRoom", code: r.code })}>{r.playing ? t("Playing") : r.players >= r.settings.seats ? t("Full") : t("Join")}</button>
              </div>
            ))}
          </div>
        )}
      </section>

    </div>
  );
}
