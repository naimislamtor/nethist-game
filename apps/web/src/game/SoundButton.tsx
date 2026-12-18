// 🔊 in a game's top bar: game sounds on/off and louder/softer. Saved on this phone, used by every game.
import { useState, useSyncExternalStore } from "react";
import { getSound, setSound, sfx, subscribeSound } from "./sfx";
import { bn } from "../bn";
import { t } from "../i18n";

export function SoundPanel() {
  const s = useSyncExternalStore(subscribeSound, getSound);
  return (
    <div className="sound-panel">
      <label className="sound-row">
        <span>{t("Game sounds")}</span>
        <input type="checkbox" className="switch" checked={s.on} onChange={(e) => { setSound({ on: e.target.checked }); if (e.target.checked) sfx.move(); }} />
      </label>
      <label className={`sound-row ${s.on ? "" : "off"}`}>
        <span aria-hidden>🔈</span>
        <input type="range" min={0} max={100} step={5} value={Math.round(s.volume * 100)} disabled={!s.on} aria-label={t("Volume")}
          onChange={(e) => setSound({ volume: Number(e.target.value) / 100 })} onPointerUp={() => sfx.move()} onKeyUp={() => sfx.move()} />
        <span aria-hidden>🔊</span>
        <b className="sound-pct">{bn(Math.round(s.volume * 100))}%</b>
      </label>
    </div>
  );
}

export function SoundButton({ className = "" }: { className?: string }) {
  const [open, setOpen] = useState(false);
  const s = useSyncExternalStore(subscribeSound, getSound);
  return (
    <span className={`sound-wrap ${className}`}>
      <button className="icon-btn" onClick={() => setOpen((o) => !o)} aria-label={t("Sound")}>{!s.on || s.volume === 0 ? "🔇" : "🔊"}</button>
      {open && (
        <>
          <span className="sound-shade" onClick={() => setOpen(false)} />
          <div className="sound-pop glass-card"><SoundPanel /></div>
        </>
      )}
    </span>
  );
}
