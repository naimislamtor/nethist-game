// "আমি": the player's profile and account things.
import { FRIEND_LIMIT, type Player } from "@game/shared";
import type { Status } from "../connection";
import { Avatar } from "./Avatar";
import { recentGames } from "../recent";
import { bn } from "../bn";

type Props = { onPicture: (f: File) => void; pictureBusy: boolean; me: Player | null; name: string; playerNo: number | null; coins: number | null; guest: boolean; friends: number; status: Status; onLogout: () => void };

export function MeTab({ onPicture, pictureBusy, me, name, playerNo, coins, guest, friends, status, onLogout }: Props) {
  const games = recentGames();
  const wins = games.filter((g) => g.won).length;
  return (
    <div className="stack page">
      <div className="profile-card">
        <label className={`pic-pick ${pictureBusy ? "busy" : ""}`} aria-label="প্রোফাইল ছবি বদলান">
          <Avatar id={me?.id} name={me?.name ?? name} size={84} />
          <span className="pic-cam">📷</span>
          {me && !me.id.startsWith("guest-") && (
            <input type="file" accept="image/*" hidden disabled={pictureBusy}
              onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) onPicture(f); }} />
          )}
        </label>
        <span className="small muted">{pictureBusy ? "ছবি আপলোড হচ্ছে…" : "ছবি বদলাতে ক্যামেরায় চাপুন"}</span>
        <h1>{me?.name ?? name}</h1>
        <span className="muted">{guest ? (playerNo ? `Guest · ID ${playerNo}` : "Guest") : playerNo ? `ID ${playerNo}` : ""}</span>
        <div className="stats">
          <div><b>🪙 {coins === null ? "—" : bn(coins)}</b><span>coin</span></div>
          <div><b>{bn(games.length)}</b><span>খেলা</span></div>
          <div><b>{bn(wins)}</b><span>জয়</span></div>
          <div><b>{bn(friends)}</b><span>বন্ধু</span></div>
        </div>
      </div>
      <div className="menu-list">
        <div className="menu-row"><span>✏️</span><b>প্রোফাইল বদলান</b><span className="soon-pill">শীঘ্রই</span></div>
        <div className="menu-row"><span>🏅</span><b>অর্জন</b><span className="soon-pill">শীঘ্রই</span></div>
        <div className="menu-row"><span>⚙️</span><b>সেটিংস</b><span className="soon-pill">শীঘ্রই</span></div>
        <div className="menu-row"><span className={`dot ${status}`} /><b>সার্ভার</b><span className="small muted">{status === "online" ? "সংযুক্ত" : "সংযোগ হচ্ছে…"}</span></div>
      </div>
      {guest && <p className="notice small">Guest হিসেবে {bn(FRIEND_LIMIT.guest)} জন পর্যন্ত বন্ধু রাখা যায়, শুধু ফ্রি খেলা। অ্যাকাউন্ট খুললে {bn(FRIEND_LIMIT.user)} জন বন্ধু আর coin পাবেন।</p>}
      <button className="btn glass" onClick={onLogout}>{guest ? "বের হন" : "লগআউট"}</button>
    </div>
  );
}
