// The first time the app opens: one small card that turns on the microphone (for voice in
// games) and the sound, so nobody is silent by accident. Shown again only if mic was refused.
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { unlockSound } from "./game/sfx";
import { t } from "./i18n";

const KEY = "nethist-perm";

export function Permissions() {
  const [open, setOpen] = useState(false);
  const [denied, setDenied] = useState(false);
  useEffect(() => {
    if (localStorage.getItem(KEY) === "done" || !navigator.mediaDevices?.getUserMedia) return;
    const tm = setTimeout(() => setOpen(true), 1200);
    return () => clearTimeout(tm);
  }, []);
  if (!open) return null;
  const allow = async () => {
    unlockSound();
    try {
      const s = await navigator.mediaDevices.getUserMedia({ audio: true });
      s.getTracks().forEach((tr) => tr.stop());
      localStorage.setItem(KEY, "done");
      setOpen(false);
    } catch { setDenied(true); }
  };
  const later = () => { unlockSound(); localStorage.setItem(KEY, "done"); setOpen(false); };
  return createPortal(
    <div className="pp-back" onClick={later}>
      <div className="pp perm" onClick={(e) => e.stopPropagation()}>
        <b className="perm-title">🎙️ 🔊 {t("Turn on mic and sound")}</b>
        <span className="small muted">{denied
          ? t("The mic is blocked. Tap the 🔒 next to the address, allow Microphone, then try again.")
          : t("So you can talk with the other players in games and hear the game sounds.")}</span>
        <button className="pp-btn go" onClick={() => void allow()}>{t("Turn on")}</button>
        <button className="pp-btn" onClick={later}>{t("Later")}</button>
      </div>
    </div>,
    document.body,
  );
}
