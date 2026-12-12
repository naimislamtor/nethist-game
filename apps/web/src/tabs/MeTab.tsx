// "আমি": the player's profile and account things.
import type { Player } from "@game/shared";
import type { Status } from "../connection";
import { Avatar } from "./Avatar";
import { recentGames } from "../recent";
import { bn } from "../bn";

type Props = { me: Player | null; name: string; playerNo: number | null; coins: number | null; guest: boolean; friends: number; status: Status; onLogout: () => void };

export function MeTab({ me, name, playerNo, coins, guest, friends, status, onLogout }: Props) {
  const games = recentGames();
  const wins = games.filter((g) => g.won).length;
  return (
    <div className="stack page">
      <div className="profile-card">
        <Avatar name={me?.name ?? name} size={84} />
        <h1>{me?.name ?? name}</h1>
        <span className="muted">{guest ? "Guest (লগইন করলে coin আর বন্ধু পাবেন)" : playerNo ? `ID ${playerNo}` : ""}</span>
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
      <button className="btn glass" onClick={onLogout}>{guest ? "বের হন" : "লগআউট"}</button>
    </div>
  );
}
