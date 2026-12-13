// Bottom sheet: pick friends to invite into the current game.
import type { Friend } from "@game/shared";
import { Avatar } from "../tabs/Avatar";
import { bn } from "../bn";

type Props = { friends: Friend[]; busy: string[]; invited: Set<string>; onInvite: (id: string) => void; onClose: () => void; game: string };

export function InviteSheet({ friends, busy, invited, onInvite, onClose, game }: Props) {
  const mine = friends.filter((f) => f.status === "friend" && !busy.includes(f.id))
    .sort((a, b) => Number(b.online) - Number(a.online) || a.name.localeCompare(b.name));
  const online = mine.filter((f) => f.online).length;
  return (
    <div className="sheet-back" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-grip" />
        <div className="sheet-head">
          <span><b>বন্ধুকে ডাকুন</b><span className="small muted">{game} · {bn(online)} জন অনলাইনে</span></span>
          <button className="icon-btn small-x" onClick={onClose} aria-label="বন্ধ">✕</button>
        </div>
        <div className="sheet-list">
          {mine.length === 0 && <div className="empty-card">এখনো কোনো বন্ধু নেই। চ্যাট পাতা থেকে বন্ধু যোগ করুন।</div>}
          {mine.map((f, i) => (
            <div key={f.id} className="invite-row" style={{ animationDelay: `${i * 35}ms` }}>
              <Avatar id={f.id} name={f.name} size={44} online={f.online} />
              <span className="person-info"><b>{f.name}</b><span className={`small ${f.online ? "on-text" : "muted"}`}>{f.online ? "● অনলাইনে" : "অফলাইন"}</span></span>
              <button className={`invite-btn ${invited.has(f.id) ? "done" : ""}`} disabled={!f.online || invited.has(f.id)} onClick={() => onInvite(f.id)}>
                {invited.has(f.id) ? "✓ ডাকা হয়েছে" : f.online ? "ডাকুন" : "অফলাইন"}
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
