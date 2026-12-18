import { firstName } from "../name";
// The lively waiting room shared by the card and board games: a garden stage with
// round seats around a "VS" bubble, Invite / Start buttons and a chat strip at the bottom.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { CHESS_EMOJIS } from "@game/shared";
import { Avatar } from "../tabs/Avatar";
import { t } from "../i18n";
import { useVoice } from "../voice/useVoice";

export type StageSeat = { id: string; name: string; connected?: boolean; ring?: string; tag?: string } | null;
type Line = { from: string; name: string; text: string };
type Emoji = { from: string; emoji: string; at: number } | null;

type Props = {
  icon: string; game: string; mode: string;
  code: string; hostId: string | null; me: string;
  seats: StageSeat[];
  chat?: Line[]; emoji?: Emoji;
  /** leave out for games without a room chat */
  onChat?: (text: string) => void; onEmoji?: (e: (typeof CHESS_EMOJIS)[number]) => void;
  onLeave: () => void; onInvite?: () => void;
  /** the big yellow button (or a waiting note) */
  action: ReactNode;
  /** shown over the stage, e.g. the last game's winner */
  banner?: ReactNode;
};

export function WaitStage({ icon, game, mode, code, hostId, me, seats, chat = [], emoji = null, onChat, onEmoji, onLeave, onInvite, action, banner }: Props) {
  const v = useVoice();
  const [copied, setCopied] = useState(false);
  const [text, setText] = useState("");
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [open, setOpen] = useState(false);
  const feed = useRef<HTMLDivElement>(null);
  useEffect(() => { feed.current?.scrollTo({ top: 1e6 }); }, [chat.length, open]);
  const host = seats.find((s) => s?.id === hostId);
  const half = Math.ceil(seats.length / 2);
  const cols = [seats.slice(0, half), seats.slice(half)];
  const showEmoji = (id: string) => emoji && emoji.from === id && Date.now() - emoji.at < 2500;
  let k = 0;

  return (
    <div className="stage">
      <div className="stage-bg" aria-hidden><i className="l1" /><i className="l2" /><i className="l3" /><i className="l4" /><i className="f1" /><i className="f2" /><i className="f3" /></div>

      <header className="stage-top">
        <button className="stage-back" onClick={onLeave} aria-label={t("Leave")}>‹</button>
        <button className="stage-title" onClick={() => { void navigator.clipboard?.writeText(code); setCopied(true); setTimeout(() => setCopied(false), 1500); }}>
          <b>{host ? t("{name}'s room", { name: host.name }) : game}</b>
          <span>{copied ? t("✓ Copied") : `${t("Room ID")}: ${code} ⧉`}</span>
        </button>
      </header>

      <div className="stage-game">
        <span className="stage-game-icon">{icon}</span>
        <span><b>{game}</b><span>{mode}</span></span>
      </div>

      {banner}

      <div className={`stage-seats n${seats.length}`}>
        {cols.map((col, c) => (
          <div key={c} className="stage-col">
            {col.map((s) => {
              const i = k++;
              return (
                <div key={s?.id ?? `e${i}`} className={`stage-seat ${s ? "" : "empty"} ${s && v.speaking.has(s.id) ? "talking" : ""}`} style={{ animationDelay: `${i * 0.07}s` }}>
                  {s
                    ? <span className="seat-ring" style={s.ring ? { background: s.ring } : undefined}><Avatar tap id={s.id} name={s.name} size={72} online={s.connected} /></span>
                    : <button className="seat-ring empty-ring" onClick={onInvite} disabled={!onInvite}>{t("Empty")}</button>}
                  {s && s.id === hostId && <span className="seat-crown">👑</span>}
                  {s && v.peers.some((p) => p.id === s.id && p.mic) && <span className="seat-mic">🎙️</span>}
                  {s && showEmoji(s.id) && <span className="emoji-pop" key={emoji!.at}>{emoji!.emoji}</span>}
                  <span className="seat-name">{s ? (s.id === me ? t("You") : firstName(s.name)) : ""}</span>
                  {s?.tag && <span className="seat-tag">{s.tag}</span>}
                </div>
              );
            })}
          </div>
        ))}
        <div className="vs-bubble"><span>VS</span></div>
      </div>

      <div className="stage-btns">
        {onInvite && <button className="pill-btn cyan" onClick={onInvite}>{t("Invite Friends")}</button>}
        {action}
      </div>

      {onChat && <div className={`stage-chat ${open ? "open" : ""}`}>
        <button className="stage-chat-toggle" onClick={() => setOpen((o) => !o)} aria-label={t("Chat")}>{open ? "⌄" : "⌃"}</button>
        <div className="stage-feed" ref={feed}>
          <div className="sys"><b>🔔 {t("system")}:</b> {t("Welcome! Be kind and have fun. Bad words and bullying are not allowed.")}</div>
          {(open ? chat : chat.slice(-2)).map((l, i) => (
            <div key={i} className={l.from === me ? "mine" : ""}><b>{l.from === me ? t("You") : l.name}:</b> {l.text}</div>
          ))}
        </div>
        {emojiOpen && (
          <div className="stage-emojis">
            {CHESS_EMOJIS.map((e) => <button key={e} onClick={() => { onEmoji?.(e); setEmojiOpen(false); }}>{e}</button>)}
          </div>
        )}
        <form className="stage-bar" onSubmit={(e) => { e.preventDefault(); if (text.trim()) { onChat(text.trim()); setText(""); } }}>
          <input value={text} onChange={(e) => setText(e.target.value)} maxLength={200} placeholder={t("Type...")} />
          {onEmoji && <button type="button" className="round" onClick={() => setEmojiOpen((o) => !o)} aria-label={t("Emoji")}>😊</button>}
          <button className="round send" disabled={!text.trim()} aria-label={t("Send")}>➤</button>
        </form>
      </div>}
      {!onChat && <div className="stage-chat"><div className="stage-feed"><div className="sys"><b>🔔 {t("system")}:</b> {t("Welcome! Be kind and have fun. Bad words and bullying are not allowed.")}</div></div></div>}
    </div>
  );
}
