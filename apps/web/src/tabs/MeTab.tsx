// "Me": the player's profile and account things.
import { InstallRow } from "../install";
import { useState } from "react";
import { FRIEND_LIMIT, type Player, type PlayerCard } from "@game/shared";
import type { Status } from "../connection";
import { Avatar } from "./Avatar";
import { openProfile } from "./ProfileSheet";
import { SoundPanel } from "../game/SoundButton";
import { recentGames } from "../recent";
import { bn } from "../bn";
import { t } from "../i18n";

type Props = { onRename: (name: string) => void; card: PlayerCard | null; onPicture: (f: File) => void; pictureBusy: boolean; me: Player | null; name: string; playerNo: number | null; coins: number | null; guest: boolean; friends: number; status: Status; onLogout: () => void };

export function MeTab({ onRename, card, onPicture, pictureBusy, me, name, playerNo, coins, guest, friends, status, onLogout }: Props) {
  const games = recentGames();
  // saved on the server when available (all devices), otherwise this phone's recent games
  const played = card && !card.noAccount ? card.stats.reduce((a, x) => a + x.played, 0) : games.length;
  const wins = card && !card.noAccount ? card.stats.reduce((a, x) => a + x.wins, 0) : games.filter((g) => g.won).length;
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const shown = me?.name ?? name;
  const save = () => { const v = draft.trim().replace(/\s+/g, " "); if (v.length >= 2 && v !== shown) onRename(v); setEditing(false); };
  return (
    <div className="stack page">
      <div className="profile-card">
        <label className={`pic-pick ${pictureBusy ? "busy" : ""}`} aria-label={t("Change profile picture")}>
          <Avatar id={me?.id} name={me?.name ?? name} size={84} />
          <span className="pic-cam">📷</span>
          {me && !me.id.startsWith("guest-") && (
            <input type="file" accept="image/*" hidden disabled={pictureBusy}
              onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) onPicture(f); }} />
          )}
        </label>
        <span className="small muted">{pictureBusy ? t("Uploading picture…") : t("Tap the camera to change your picture")}</span>
        {editing ? (
          <form className="name-edit" onSubmit={(e) => { e.preventDefault(); save(); }}>
            <input autoFocus value={draft} minLength={2} maxLength={24} onChange={(e) => setDraft(e.target.value)} aria-label={t("Your name")} />
            <button className="btn primary" disabled={draft.trim().length < 2}>{t("Save")}</button>
            <button type="button" className="btn glass" onClick={() => setEditing(false)}>{t("Cancel")}</button>
          </form>
        ) : (
          <h1 className="name-line">{shown}{me && <button className="name-pen" onClick={() => { setDraft(shown); setEditing(true); }} aria-label={t("Change name")}>✏️</button>}</h1>
        )}
        <span className="muted">{guest ? (playerNo ? `Guest · ID ${playerNo}` : "Guest") : playerNo ? `ID ${playerNo}` : ""}</span>
        <div className="stats">
          <div><b>🪙 {coins === null ? "—" : bn(coins)}</b><span>coin</span></div>
          <div><b>{bn(played)}</b><span>{t("Games")}</span></div>
          <div><b>{bn(wins)}</b><span>{t("Wins")}</span></div>
          <div><b>{bn(friends)}</b><span>{t("Friends")}</span></div>
        </div>
      </div>
      <div className="menu-list">
        {me && <button className="menu-row" onClick={() => openProfile(me.id, shown)}><span>📊</span><b>{t("My profile card")}</b><span className="small muted">{t("Wins in every game")}</span></button>}
        <div className="menu-row"><span>🏅</span><b>{t("Achievements")}</b><span className="soon-pill">{t("Soon")}</span></div>
        <div className="menu-sound"><SoundPanel /></div>
        <InstallRow />
        <div className="menu-row"><span className={`dot ${status}`} /><b>{t("Server")}</b><span className="small muted">{status === "online" ? t("Connected") : t("Connecting…")}</span></div>
      </div>
      {guest && <p className="notice small">{t("As a guest you can have up to {g} friends and play free games only. Open an account to get {u} friends and coins.", { g: FRIEND_LIMIT.guest, u: FRIEND_LIMIT.user })}</p>}
      <button className="btn glass" onClick={onLogout}>{guest ? t("Leave") : t("Log out")}</button>
    </div>
  );
}
