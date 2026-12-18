// Tap any player's picture (in a game, a waiting room, a list): their profile card pops up,
// with wins per game and a friend request / quick message.
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import type { ClientMessage, Friend, PlayerCard } from "@game/shared";
import { Avatar } from "./Avatar";
import { bn } from "../bn";
import { t } from "../i18n";

const GAMES: { id: PlayerCard["stats"][number]["game"]; icon: string; name: string }[] = [
  { id: "ludo", icon: "🎲", name: t("Ludo") },
  { id: "chess", icon: "♟", name: t("Chess") },
  { id: "sholo", icon: "⚪", name: t("Sholo Guti") },
  { id: "rong", icon: "🎴", name: t("Rongberong") },
  { id: "spy", icon: "🕵️", name: t("Who is Spy") },
];

// ---- a tiny store: anything can ask to open a profile ----
type Want = { id: string; name: string } | null;
let want: Want = null;
const subs = new Set<(w: Want) => void>();
export function openProfile(id: string, name: string) {
  if (!id) return;
  want = { id, name };
  subs.forEach((f) => f(want));
}
export function useProfileWanted(): [Want, () => void] {
  const [w, setW] = useState<Want>(want);
  useEffect(() => { subs.add(setW); return () => { subs.delete(setW); }; }, []);
  return [w, () => { want = null; subs.forEach((f) => f(null)); }];
}

/** Put on any element that shows a player: tapping it opens their profile. */
export const profileTap = (id: string | null | undefined, name: string) =>
  id ? { "data-pid": id, "data-pname": name } as Record<string, string> : {};

type Props = {
  who: { id: string; name: string };
  card: PlayerCard | null;
  me: string | null;
  guest: boolean;
  friends: Friend[];
  send: (m: ClientMessage) => void;
  onClose: () => void;
};

export function ProfileSheet({ who, card, me, guest, friends, send, onClose }: Props) {
  const [text, setText] = useState("");
  const [sent, setSent] = useState(false);
  const isBot = who.id.startsWith("bot-");
  const self = who.id === me;
  const c = card && card.id === who.id ? card : null;
  // the friend list is pushed live, so it wins over the card fetched a moment ago
  const live = friends.find((f) => f.id === who.id)?.status;
  const rel = live ?? c?.friend ?? null;
  const name = c?.name || who.name;
  const total = (c?.stats ?? []).reduce((a, s) => ({ played: a.played + s.played, wins: a.wins + s.wins }), { played: 0, wins: 0 });
  const pct = (w: number, p: number) => (p ? `${bn(Math.round((w / p) * 100))}%` : "—");
  const canFriend = !self && !guest && !isBot && c && !c.noAccount;

  // on <body>: some layers (the toasts) are moved with a transform, which would trap a fixed sheet
  return createPortal(
    <div className="sheet-back profile-back" onClick={onClose}>
      <div className="sheet profile-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-grip" />
        <button className="icon-btn small-x profile-x" onClick={onClose} aria-label={t("Close")}>✕</button>
        <div className="profile-top">
          <Avatar id={isBot ? null : who.id} name={name} size={84} online={rel === "friend" ? friends.find((f) => f.id === who.id)?.online : undefined} />
          <b className="profile-name">{name}{isBot && " 🤖"}</b>
          <span className="small muted">{isBot ? t("Computer player") : c?.playerNo ? `ID ${c.playerNo}` : c?.noAccount ? t("Guest") : ""}</span>
        </div>

        {!isBot && (
          !c ? <div className="muted small center">{t("Loading…")}</div> : (
            <>
              <div className="stats profile-total">
                <div><b>{bn(total.played)}</b><span>{t("Games")}</span></div>
                <div><b>{bn(total.wins)}</b><span>{t("Wins")}</span></div>
                <div><b>{pct(total.wins, total.played)}</b><span>{t("Win rate")}</span></div>
              </div>
              <div className="profile-games">
                {GAMES.map((g) => {
                  const s = c.stats.find((x) => x.game === g.id) ?? { played: 0, wins: 0 };
                  return (
                    <div key={g.id} className="profile-game">
                      <span className="pg-name">{g.icon} {g.name}</span>
                      <span><b>{bn(s.wins)}</b>/{bn(s.played)} {t("won")}</span>
                      <span className="pg-pct">{pct(s.wins, s.played)}</span>
                    </div>
                  );
                })}
              </div>
            </>
          )
        )}

        {canFriend && (
          rel === "friend" ? (
            <form className="profile-dm" onSubmit={(e) => { e.preventDefault(); const v = text.trim(); if (!v) return; send({ type: "dmSend", to: who.id, text: v }); setText(""); setSent(true); }}>
              <input value={text} maxLength={500} placeholder={t("Message {name}…", { name })} onChange={(e) => { setText(e.target.value); setSent(false); }} />
              <button className="btn primary" disabled={!text.trim()}>{t("Send")}</button>
              {sent && <span className="small on-text profile-sent">{t("✓ Sent")}</span>}
            </form>
          ) : rel === "outgoing" ? (
            <button className="btn glass" disabled>{t("✓ Friend request sent")}</button>
          ) : rel === "incoming" ? (
            <button className="btn primary" onClick={() => send({ type: "friendRespond", userId: who.id, accept: true })}>{t("Accept friend request")}</button>
          ) : (
            <button className="btn primary" onClick={() => send({ type: "friendRequest", userId: who.id })}>{t("➕ Add friend")}</button>
          )
        )}
        {!self && guest && !isBot && <p className="small muted center">{t("Log in to add friends")}</p>}
      </div>
    </div>,
    document.body,
  );
}
