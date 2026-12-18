// Messenger-style chat: friends online on top, then conversations; tap one to
// open a private chat with that friend. Find people / requests sit behind "+".
import { useEffect, useRef, useState } from "react";
import { CHAT_KEEP_HOURS, FRIEND_LIMIT, MAX_UNANSWERED, VOICE_MAX_MS, type ClientMessage, type Friend, type FriendWhere, type Group, type Player, type Voice } from "@game/shared";
import { Avatar } from "./Avatar";
import { bn } from "../bn";
import { canRecord, clock, startRecording, type Recording } from "./voice";
import { t } from "../i18n";

type Props = {
  me: Player | null;
  guest: boolean;
  friends: Friend[];
  results: { id: string; name: string; playerNo: number }[] | null;
  groups: Group[];
  unread: Record<string, number>;
  onOpen: (id: string) => void;
  onOpenGroup: (id: string) => void;
  send: (m: ClientMessage) => void;
  clearResults: () => void;
  /** which game room each online friend is in */
  where?: Record<string, FriendWhere>;
  onJoin?: (w: FriendWhere) => void;
};

const GAME_ICON: Record<string, string> = { ludo: "🎲", chess: "♞", sholo: "⚫", rong: "🎴", spy: "🕵️" };

function when(at: number) {
  const d = new Date(at), now = new Date();
  if (d.toDateString() === now.toDateString()) {
    const h = d.getHours(), m = d.getMinutes();
    return `${bn(h % 12 || 12)}:${bn(String(m).padStart(2, "0"))}`;
  }
  const days = Math.round((now.getTime() - at) / 86_400_000);
  return days <= 1 ? t("Yesterday") : t("{n} d", { n: days });
}

export function ChatList({ me, guest, friends, results, groups, unread, onOpen, onOpenGroup, send, clearResults, where = {}, onJoin }: Props) {
  const [adding, setAdding] = useState(false);
  const [making, setMaking] = useState(false);
  const [q, setQ] = useState("");
  const incoming = friends.filter((f) => f.status === "incoming");
  const outgoing = friends.filter((f) => f.status === "outgoing");
  const list = friends.filter((f) => f.status === "friend");
  const online = list.filter((f) => f.online);
  const known = new Map(friends.map((f) => [f.id, f.status]));

  if (guest) {
    return (
      <div className="stack page">
        <h2 className="section-title">{t("Chat")}</h2>
        <div className="empty-card big-empty"><span>💬</span>{t("To chat with friends, tap “Play as guest” again or log in")}</div>
      </div>
    );
  }

  return (
    <div className="stack page messenger">
      <div className="chat-head">
        <h2 className="section-title">{t("Chat")}</h2>
        {list.length > 0 && !adding && (
          <button className={`round-btn ghost ${making ? "on" : ""}`} onClick={() => setMaking((m) => !m)} aria-label={t("Make a group")}>{making ? "✕" : "👥"}</button>
        )}
        <button className={`round-btn ${adding ? "on" : ""}`} onClick={() => { setAdding((a) => !a); setMaking(false); clearResults(); setQ(""); }} aria-label={t("Add friend")}>
          {adding ? "✕" : "＋"}
          {!adding && incoming.length > 0 && <span className="badge">{bn(incoming.length)}</span>}
        </button>
      </div>

      {adding && (
        <div className="add-panel">
          <form className="search" onSubmit={(e) => { e.preventDefault(); if (q.trim()) send({ type: "friendSearch", q: q.trim() }); }}>
            <input value={q} autoFocus onChange={(e) => setQ(e.target.value)} placeholder={t("Search by name or ID")} maxLength={40} />
            <button className="btn primary">{t("Search")}</button>
          </form>
          {results?.length === 0 && <span className="muted small">{t("No one found")}</span>}
          {results?.map((r) => {
            const st = known.get(r.id);
            return (
              <div key={r.id} className="person-row">
                <Avatar tap id={r.id} name={r.name} size={42} />
                <span className="person-info"><b>{r.name}</b><span className="small muted">ID {r.playerNo}</span></span>
                {st === "friend" ? <span className="small muted">{t("Friend ✓")}</span>
                  : st === "outgoing" ? <span className="small muted">{t("Sent")}</span>
                  : <button className="btn primary small-btn" onClick={() => send({ type: "friendRequest", userId: r.id })}>{st === "incoming" ? t("Accept") : t("＋ Friend")}</button>}
              </div>
            );
          })}
          {incoming.length > 0 && <b className="small">{t("Friend requests")}</b>}
          {incoming.map((f) => (
            <div key={f.id} className="person-row">
              <Avatar tap id={f.id} name={f.name} size={42} online={f.online} />
              <span className="person-info"><b>{f.name}</b><span className="small muted">{t("Wants to be your friend")}</span></span>
              <button className="btn primary small-btn" onClick={() => send({ type: "friendRespond", userId: f.id, accept: true })}>{t("Accept")}</button>
              <button className="icon-btn small-x" onClick={() => send({ type: "friendRespond", userId: f.id, accept: false })} aria-label={t("No")}>✕</button>
            </div>
          ))}
          {outgoing.length > 0 && <span className="muted small">{t("Pending: {names}", { names: outgoing.map((f) => f.name).join(", ") })}</span>}
          <span className="muted small">{t("Friends: {n} / {max}", { n: list.length + outgoing.length, max: me?.guest ? FRIEND_LIMIT.guest : FRIEND_LIMIT.user })}</span>
        </div>
      )}

      {making && <NewGroup friends={list} onCreate={(name, members) => { send({ type: "groupCreate", name, members }); setMaking(false); }} />}

      {!adding && incoming.length > 0 && (
        <button className="request-banner" onClick={() => setAdding(true)}>
          🤝 <b>{t("{n} friend requests", { n: incoming.length })}</b> <span>{t("View ›")}</span>
        </button>
      )}

      {online.length > 0 && (
        <div className="online-strip">
          {online.map((f) => (
            <div key={f.id} className="online-friend">
              <button className="of-face" onClick={() => onOpen(f.id)}>
                <Avatar id={f.id} name={f.name} size={56} online />
                {where[f.id] && <i className="of-game">{GAME_ICON[where[f.id].game]}</i>}
              </button>
              <span>{f.name.split(" ")[0]}</span>
              {where[f.id] && onJoin && (
                <button className={`of-join ${where[f.id].private ? "priv" : ""}`} onClick={() => onJoin(where[f.id])}>
                  {where[f.id].private ? "🔒" : where[f.id].locked ? "🔑" : "▶"} {t("Join")}
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {groups.length > 0 && (
        <div className="convo-list">
          {groups.map((g) => {
            const n = unread["g:" + g.id] ?? 0;
            return (
              <button key={g.id} className={`convo ${n ? "unread" : ""}`} onClick={() => onOpenGroup(g.id)}>
                <GroupAvatar group={g} size={54} />
                <span className="person-info">
                  <b>{g.name}</b>
                  <span className="ellipsis preview">{g.last ? `${g.last.fromMe ? t("You") : g.last.fromName}: ${g.last.text}` : t("{n} members", { n: g.members.length })}</span>
                </span>
                <span className="convo-meta">
                  {g.last && <span className="small muted">{when(g.last.at)}</span>}
                  {n > 0 && <span className="count">{bn(n)}</span>}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {list.length === 0 ? (
        <div className="empty-card big-empty">
          <span>👋</span>
          {t("No friends yet")}
          <button className="btn primary" onClick={() => setAdding(true)}>{t("＋ Find friends")}</button>
        </div>
      ) : (
        <div className="convo-list">
          {list.map((f) => {
            const n = unread[f.id] ?? 0;
            return (
              <button key={f.id} className={`convo ${n ? "unread" : ""}`} onClick={() => onOpen(f.id)}>
                <Avatar id={f.id} name={f.name} size={54} online={f.online} />
                <span className="person-info">
                  <b>{f.name}</b>
                  <span className="ellipsis preview">{f.last ? `${f.last.fromMe ? t("You: ") : ""}${f.last.text}` : t("Say hi 👋")}</span>
                </span>
                <span className="convo-meta">
                  {f.last && <span className="small muted">{when(f.last.at)}</span>}
                  {n > 0 && <span className="count">{bn(n)}</span>}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function GroupAvatar({ group, size }: { group: Group; size: number }) {
  const [a, b] = group.members;
  return (
    <span className="group-av" style={{ width: size, height: size }}>
      <Avatar id={a?.id} name={a?.name ?? group.name} size={size * 0.66} />
      <Avatar id={b?.id} name={b?.name ?? group.name} size={size * 0.66} />
    </span>
  );
}

function NewGroup({ friends, onCreate }: { friends: Friend[]; onCreate: (name: string, members: string[]) => void }) {
  const [name, setName] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  return (
    <form className="add-panel" onSubmit={(e) => { e.preventDefault(); if (name.trim() && picked.length) onCreate(name.trim(), picked); }}>
      <b>{t("New group")}</b>
      <input value={name} autoFocus onChange={(e) => setName(e.target.value)} placeholder={t("Group name")} maxLength={40} />
      <span className="small muted">{t("Pick friends")}</span>
      <div className="pick-list">
        {friends.map((f) => (
          <button type="button" key={f.id} className={`pick ${picked.includes(f.id) ? "on" : ""}`} onClick={() => toggle(f.id)}>
            <Avatar id={f.id} name={f.name} size={34} />
            <span>{f.name}</span>
            <i>{picked.includes(f.id) ? "✓" : ""}</i>
          </button>
        ))}
      </div>
      <button className="btn primary" disabled={!name.trim() || !picked.length}>{t("Make group")}{picked.length ? ` (${t("{n} people", { n: picked.length + 1 })})` : ""}</button>
    </form>
  );
}

export type ChatLine = { id: number; from: string | null; fromName?: string; text: string; at: number; voice?: Voice; pic?: { url: string } };

/** A voice message bubble: play / pause and a progress bar. */
function VoiceNote({ voice }: { voice: Voice }) {
  const audio = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [pos, setPos] = useState(0);
  const toggle = () => {
    if (!audio.current) {
      const a = new Audio(voice.url);
      a.ontimeupdate = () => setPos(a.currentTime * 1000);
      a.onended = () => { setPlaying(false); setPos(0); };
      a.onerror = () => setPlaying(false);
      audio.current = a;
    }
    const a = audio.current;
    if (a.paused) { document.querySelectorAll("audio").forEach((x) => x !== a && x.pause()); void a.play(); setPlaying(true); }
    else { a.pause(); setPlaying(false); }
  };
  useEffect(() => () => audio.current?.pause(), []);
  const pct = Math.min(100, (pos / Math.max(voice.ms, 1)) * 100);
  return (
    <span className="voice-note">
      <button type="button" className="play" onClick={toggle} aria-label={playing ? t("Pause") : t("Play")}>{playing ? "❚❚" : "▶"}</button>
      <span className="wave"><span style={{ width: `${pct}%` }} /></span>
      <span className="dur">{bn(clock(playing || pos ? pos : voice.ms))}</span>
    </span>
  );
}

/** A chat screen (one friend or a group), full screen like Messenger. */
export function Conversation({ title, subtitle, online, avatar, me, messages: all, group, onSend, onVoice, onPic, onBack, onLeave }: {
  title: string; subtitle: string; online?: boolean; avatar: React.ReactNode; me: string; messages: ChatLine[];
  group?: boolean; onSend: (t: string) => void; onVoice: (blob: Blob, ms: number) => void; onPic: (f: File) => void; onBack: () => void; onLeave?: () => void;
}) {
  // chat disappears after 48 hours (the server deletes it every hour; hide it here right away)
  const messages = all.filter((m) => Date.now() - m.at < CHAT_KEEP_HOURS * 3_600_000);
  const [big, setBig] = useState<string | null>(null);
  const picInput = useRef<HTMLInputElement>(null);
  const [text, setText] = useState("");
  const [rec, setRec] = useState<Recording | null>(null);
  const [now, setNow] = useState(Date.now());
  const [micError, setMicError] = useState<string | null>(null);
  const recRef = useRef<Recording | null>(null);
  recRef.current = rec;
  useEffect(() => { if (!rec) return; const t = setInterval(() => setNow(Date.now()), 250); return () => clearInterval(t); }, [rec]);
  useEffect(() => () => recRef.current?.cancel(), []);
  const finish = async () => {
    const r = recRef.current;
    if (!r) return;
    setRec(null);
    const out = await r.stop();
    if (out) onVoice(out.blob, out.ms);
  };
  const record = async () => {
    setMicError(null);
    try { setRec(await startRecording(() => void finish())); setNow(Date.now()); }
    catch { setMicError(t("Couldn't turn on the microphone. Allow the browser to use the mic.")); }
  };
  const [menu, setMenu] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [messages.length]);
  // one-to-one: after MAX_UNANSWERED messages in a row, wait for their reply
  let mineInRow = 0;
  for (let i = messages.length - 1; i >= 0 && messages[i].from === me; i--) mineInRow++;
  const waiting = !group && mineInRow >= MAX_UNANSWERED;
  return (
    <div className="conversation">
      <div className="convo-head">
        <button className="back" onClick={onBack} aria-label={t("Back")}>‹</button>
        {avatar}
        <span className="person-info"><b>{title}</b><span className={`small ${online ? "online-txt" : "muted"}`}>{subtitle}</span></span>
        {onLeave && (
          <div className="bell-wrap">
            <button className="icon-btn" onClick={() => setMenu((m) => !m)} aria-label={t("More")}>⋯</button>
            {menu && (
              <div className="bell-menu glass-card">
                <button className="bell-item" onClick={() => { if (confirm(t("Leave the group?"))) onLeave(); }}>🚪 <span>{t("Leave group")}</span></button>
              </div>
            )}
          </div>
        )}
      </div>
      <div className="bubbles">
        {messages.length === 0 && (
          <div className="convo-start">
            {avatar}
            <b>{title}</b>
            <span className="muted small">{group ? t("Group created. Say hi to everyone! 👋") : t("You are friends now. Say hi! 👋")}</span>
          </div>
        )}
        {messages.map((m, i) => {
          const mine = m.from === me;
          const prev = messages[i - 1], next = messages[i + 1];
          const first = !prev || prev.from !== m.from || m.at - prev.at > 300_000;
          const last = !next || next.from !== m.from || next.at - m.at > 300_000;
          const who = m.fromName ?? title;
          return (
            <div key={m.id} className={`row ${mine ? "mine" : ""} ${first ? "first" : ""}`}>
              {!mine && <span className="row-av">{last && <Avatar tap id={m.from} name={who} size={28} />}</span>}
              <div className={`bubble ${mine ? "mine" : ""} ${first ? "first" : ""} ${last ? "last" : ""}`}>
                {group && !mine && first && <em className="who">{who}</em>}
                {m.voice ? <VoiceNote voice={m.voice} />
                  : m.pic ? <img className="chat-pic" src={m.pic.url} alt={t("Picture")} loading="lazy" onClick={() => setBig(m.pic!.url)} />
                  : m.text}
                {last && <i>{when(m.at)}</i>}
              </div>
            </div>
          );
        })}
        <div className="keep-note small muted">⏳ {t("Messages and pictures disappear after 48 hours")}</div>
        <div ref={end} />
      </div>
      {big && <div className="pic-view" onClick={() => setBig(null)}><img src={big} alt="" /></div>}
      {micError && <div className="mic-error">{micError}</div>}
      {waiting ? (
        <div className="composer waiting">⏳ {t("You can send another message once they reply")}</div>
      ) : rec ? (
        <div className="composer recording">
          <button type="button" className="icon-btn" onClick={() => { rec.cancel(); setRec(null); }} aria-label={t("Cancel")}>✕</button>
          <span className="rec-dot" />
          <span className="rec-time">{bn(clock(now - rec.startedAt))} / {bn(clock(VOICE_MAX_MS))}</span>
          <span className="rec-bar"><span style={{ width: `${Math.min(100, ((now - rec.startedAt) / VOICE_MAX_MS) * 100)}%` }} /></span>
          <button type="button" className="send" onClick={() => void finish()} aria-label={t("Send voice")}>➤</button>
        </div>
      ) : (
        <form className="composer" onSubmit={(e) => { e.preventDefault(); if (text.trim()) { onSend(text.trim()); setText(""); } }}>
          {/* only pictures / screenshots, no other files */}
          <input ref={picInput} type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) onPic(f); }} />
          <button type="button" className="icon-btn pic-btn" onClick={() => picInput.current?.click()} aria-label={t("Send a picture")}>📷</button>
          <input value={text} onChange={(e) => setText(e.target.value)} maxLength={500} placeholder={t("Type a message…")} />
          {!text.trim() && canRecord()
            ? <button type="button" className="send mic" onClick={() => void record()} aria-label={t("Record voice")}>🎤</button>
            : <button className="send" disabled={!text.trim()} aria-label={t("Send")}>➤</button>}
        </form>
      )}
    </div>
  );
}
