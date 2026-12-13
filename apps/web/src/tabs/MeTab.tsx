// "Me": the player's profile and account things.
import { FRIEND_LIMIT, type Player } from "@game/shared";
import type { Status } from "../connection";
import { Avatar } from "./Avatar";
import { recentGames } from "../recent";
import { bn } from "../bn";
import { t } from "../i18n";

type Props = { onPicture: (f: File) => void; pictureBusy: boolean; me: Player | null; name: string; playerNo: number | null; coins: number | null; guest: boolean; friends: number; status: Status; onLogout: () => void };

export function MeTab({ onPicture, pictureBusy, me, name, playerNo, coins, guest, friends, status, onLogout }: Props) {
  const games = recentGames();
  const wins = games.filter((g) => g.won).length;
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
        <h1>{me?.name ?? name}</h1>
        <span className="muted">{guest ? (playerNo ? `Guest · ID ${playerNo}` : "Guest") : playerNo ? `ID ${playerNo}` : ""}</span>
        <div className="stats">
          <div><b>🪙 {coins === null ? "—" : bn(coins)}</b><span>coin</span></div>
          <div><b>{bn(games.length)}</b><span>{t("Games")}</span></div>
          <div><b>{bn(wins)}</b><span>{t("Wins")}</span></div>
          <div><b>{bn(friends)}</b><span>{t("Friends")}</span></div>
        </div>
      </div>
      <div className="menu-list">
        <div className="menu-row"><span>✏️</span><b>{t("Edit profile")}</b><span className="soon-pill">{t("Soon")}</span></div>
        <div className="menu-row"><span>🏅</span><b>{t("Achievements")}</b><span className="soon-pill">{t("Soon")}</span></div>
        <div className="menu-row"><span>⚙️</span><b>{t("Settings")}</b><span className="soon-pill">{t("Soon")}</span></div>
        <div className="menu-row"><span className={`dot ${status}`} /><b>{t("Server")}</b><span className="small muted">{status === "online" ? t("Connected") : t("Connecting…")}</span></div>
      </div>
      {guest && <p className="notice small">{t("As a guest you can have up to {g} friends and play free games only. Open an account to get {u} friends and coins.", { g: FRIEND_LIMIT.guest, u: FRIEND_LIMIT.user })}</p>}
      <button className="btn glass" onClick={onLogout}>{guest ? t("Leave") : t("Log out")}</button>
    </div>
  );
}
