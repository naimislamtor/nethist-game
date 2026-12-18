// Bottom sheet: pick friends to invite into the current game.
import type { Friend } from "@game/shared";
import { Avatar } from "../tabs/Avatar";
import { bn } from "../bn";
import { t } from "../i18n";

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
          <span><b>{t("Invite friends")}</b><span className="small muted">{game} · {t("{n} online", { n: online })}</span></span>
          <button className="icon-btn small-x" onClick={onClose} aria-label={t("Close")}>✕</button>
        </div>
        <div className="sheet-list">
          {mine.length === 0 && <div className="empty-card">{t("No friends yet. Add friends from the Chat tab.")}</div>}
          {mine.map((f, i) => (
            <div key={f.id} className="invite-row" style={{ animationDelay: `${i * 35}ms` }}>
              <Avatar tap id={f.id} name={f.name} size={44} online={f.online} />
              <span className="person-info"><b>{f.name}</b><span className={`small ${f.online ? "on-text" : "muted"}`}>{f.online ? t("● Online") : t("Offline")}</span></span>
              <button className={`invite-btn ${invited.has(f.id) ? "done" : ""}`} disabled={!f.online || invited.has(f.id)} onClick={() => onInvite(f.id)}>
                {invited.has(f.id) ? t("✓ Invited") : f.online ? t("Invite") : t("Offline")}
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
