// The floating voice buttons on every game screen: my mic, the speaker, and who is talking.
import { useState } from "react";
import { voice } from "./rtc";
import { useVoice } from "./useVoice";
import { t } from "../i18n";

type Props = { me: string; names: Record<string, string>; lockedText?: string; /** a row at the bottom left instead of a column on the right */ row?: boolean };

export function VoiceDock({ me, names, lockedText, row }: Props) {
  const v = useVoice();
  const [busy, setBusy] = useState(false);
  if (!v.joined) return null;
  const talking = [...v.speaking].filter((id) => id !== me || v.mic);
  const others = v.peers.filter((p) => p.id !== me);
  const micsOn = others.filter((p) => p.mic).length;
  const toggleMic = async () => {
    setBusy(true);
    await voice.setMic(!v.mic);
    setBusy(false);
  };
  return (
    <div className={`voice-dock ${row ? "row" : ""}`}>
      <button className={`vd-btn mic ${v.mic ? (v.locked ? "locked" : "on") : ""} ${v.speaking.has(me) && v.mic && !v.locked ? "talk" : ""}`}
        disabled={busy} onClick={() => void toggleMic()} aria-label={v.mic ? t("Turn mic off") : t("Turn mic on")}>
        <span>{v.mic ? (v.locked ? "🔒" : "🎙️") : "🎙️"}</span>
        {!v.mic && <i className="vd-slash" />}
      </button>
      <button className={`vd-btn ${v.deaf ? "" : "on-soft"}`} onClick={() => voice.setDeaf(!v.deaf)} aria-label={v.deaf ? t("Sound on") : t("Sound off")}>
        {v.deaf ? "🔇" : "🔊"}
      </button>
      <span className="vd-count" title={t("Mics on")}>🎧 {others.length ? `${micsOn}/${others.length}` : "0"}</span>
      {v.error === "mic" && <div className="vd-tip error">{t("Allow the microphone in your browser to talk")}</div>}
      {v.mic && v.locked && lockedText && <div className="vd-tip">{lockedText}</div>}
      {!v.mic && !v.error && others.some((p) => p.mic) && talking.length === 0 && <div className="vd-tip soft">{t("Tap 🎙️ to talk")}</div>}
      {talking.length > 0 && (
        <div className="vd-talking">
          {talking.slice(0, 3).map((id) => <span key={id}><i className="vd-wave"><b /><b /><b /></i>{id === me ? t("You") : names[id] ?? t("Someone")}</span>)}
        </div>
      )}
    </div>
  );
}
