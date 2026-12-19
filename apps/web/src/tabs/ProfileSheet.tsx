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
  // shown at once (not only after the card loads); hidden only for players with no account
  const canFriend = !self && !guest && !isBot && !c?.noAccount;

  const [writing, setWriting] = useState(false);
  const [asked, setAsked] = useState(false); // tapped Add friend: show it at once, the list catches up
  useEffect(() => { if (!asked || rel) return; const tm = setTimeout(() => setAsked(false), 5000); return () => clearTimeout(tm); }, [asked, rel]);
  const played = c ? GAMES.map((g) => ({ g, s: c.stats.find((x) => x.game === g.id) })).filter((x) => x.s && x.s.played > 0) : [];

  const action = !canFriend ? null
    : rel === "friend" ? <button className="pp-btn" onClick={() => setWriting((w) => !w)}>💬 {t("Message")}</button>
    : rel === "outgoing" || (asked && !rel) ? <button className="pp-btn done" disabled>✓ {t("Request sent")}</button>
    : rel === "incoming" ? <button className="pp-btn go" onClick={() => send({ type: "friendRespond", userId: who.id, accept: true })}>✓ {t("Accept")}</button>
    : <button className="pp-btn go" onClick={() => { setAsked(true); send({ type: "friendRequest", userId: who.id }); }}>➕ {t("Add friend")}</button>;

  // on <body>: some layers (the toasts) are moved with a transform, which would trap a fixed popup
  return createPortal(
    <div className="pp-back" onClick={onClose}>
      <div className={`pp ${document.querySelector(".shell.light") ? "light" : ""}`} onClick={(e) => e.stopPropagation()}>
        <div className="pp-head">
          <Avatar id={isBot ? null : who.id} name={name} size={46} online={rel === "friend" ? friends.find((f) => f.id === who.id)?.online : undefined} />
          <span className="pp-who">
            <b>{name}{isBot && " 🤖"}</b>
            <span className="small muted">{isBot ? t("Computer player") : c?.playerNo ? `ID ${c.playerNo}` : c?.noAccount ? t("Guest") : c ? "" : t("Loading…")}</span>
          </span>
          <button className="pp-x" onClick={onClose} aria-label={t("Close")}>✕</button>
        </div>

        {c && !isBot && (
          <div className="pp-stats small">
            <span>🎮 <b>{bn(total.played)}</b> {t("Games")}</span>
            <span>🏆 <b>{bn(total.wins)}</b> {t("Wins")}</span>
            <span>📈 <b>{pct(total.wins, total.played)}</b></span>
          </div>
        )}
        {played.length > 0 && (
          <div className="pp-games">
            {played.map(({ g, s }) => <span key={g.id} className="pp-chip" title={g.name}>{g.icon} {bn(s!.wins)}/{bn(s!.played)}</span>)}
          </div>
        )}

        {action}
        {writing && rel === "friend" && (
          <form className="pp-dm" onSubmit={(e) => { e.preventDefault(); const v = text.trim(); if (!v) return; send({ type: "dmSend", to: who.id, text: v }); setText(""); setSent(true); }}>
            <input autoFocus value={text} maxLength={500} placeholder={t("Message {name}…", { name })} onChange={(e) => { setText(e.target.value); setSent(false); }} />
            <button className="pp-send" disabled={!text.trim()} aria-label={t("Send")}>➤</button>
          </form>
        )}
        {sent && <span className="small on-text center">{t("✓ Sent")}</span>}
        {!self && guest && !isBot && <span className="small muted center">{t("Log in to add friends")}</span>}
      </div>
    </div>,
    document.body,
  );
}
