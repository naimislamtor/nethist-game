// A Who is Spy room: numbered seats down both sides, the word plaque on top, the clock and
// DONE button in the middle, and the room log (system, judge and players' messages) below.
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  CHESS_EMOJIS, SPY_CLUE_MAX, SPY_CLUE_MS, SPY_MAX_PLAYERS, SPY_MIN_PLAYERS, SPY_NAME_MAX, SPY_PASSWORD_MAX, SPY_REVEAL_MS, SPY_BALLOT_MS, SPY_VOTE_MS,
  spyCatText, spyWordText, type ClientMessage, type Friend, type SpyLog, type SpyMode, type SpyPlayer, type SpyView,
} from "@game/shared";
import { Avatar } from "../tabs/Avatar";
import { bn } from "../bn";
import { InviteSheet } from "../game/InviteSheet";
import { CONFETTI, sfx, sfx2 } from "../game/sfx";
import { lang, t } from "../i18n";
import { useVoice } from "../voice/useVoice";
import { SpyRules } from "./SpyLobby";

type Emoji = { from: string; emoji: string; at: number } | null;
type Props = { room: SpyView; me: string; send: (m: ClientMessage) => void; friends: Friend[]; emoji: Emoji };
type Sheet = null | "menu" | "people" | "settings" | "help" | "invite";

/** The clue saved when the player said their clue out loud instead of typing it. */
const VOICE_CLUE = "🎙️";

export function SpyRoom({ room, me, send, friends, emoji }: Props) {
  const v = useVoice();
  const [sheet, setSheet] = useState<Sheet>(null);
  const [chatOpen, setChatOpen] = useState(false);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [typing, setTyping] = useState(false);
  const [text, setText] = useState("");
  const [clue, setClue] = useState("");
  const [invited, setInvited] = useState<Set<string>>(new Set());
  const [, tick] = useState(0);
  const got = useRef(Date.now());
  const prev = useRef(room);
  const logBox = useRef<HTMLDivElement>(null);
  useEffect(() => { const i = setInterval(() => tick((n) => n + 1), 250); return () => clearInterval(i); }, []);
  // keep the newest message in view, also when the keyboard or a phone rotation resizes the box
  useEffect(() => {
    const b = logBox.current;
    if (!b) return;
    const down = () => { b.scrollTop = b.scrollHeight; };
    down();
    const ro = new ResizeObserver(down);
    ro.observe(b);
    return () => ro.disconnect();
  }, [room.log.length]);
  useEffect(() => {
    got.current = Date.now();
    const p = prev.current;
    prev.current = room;
    if (room.phase === "clue" && room.turn === room.mySeat && (p.phase !== "clue" || p.turn !== room.turn)) sfx2.turn();
    if (room.phase === "vote" && p.phase !== "vote") sfx2.turn();
    if (room.phase === "reveal" && p.phase !== "reveal") sfx2.alarm();
    if (room.result?.stage === "out" && p.result?.stage !== "out") (room.result.out ? sfx.capture : sfx.move)();
    if (room.phase === "over" && p.phase !== "over") sfx.win();
    if (room.phase !== "clue" || p.turn !== room.turn) { setTyping(false); setClue(""); }
  }, [room]);

  const playing = room.phase === "clue" || room.phase === "vote" || room.phase === "reveal";
  const mine = room.mySeat !== null ? room.seats[room.mySeat] : null;
  const manage = me === room.ownerId || room.admins.includes(me) || room.hostId === me;
  const seated = room.seats.filter((s): s is SpyPlayer => !!s);
  const left = Math.max(0, room.left - (Date.now() - got.current));
  const total = room.phase === "clue" ? SPY_CLUE_MS : room.phase === "vote" ? SPY_VOTE_MS : room.result?.stage === "ballots" ? SPY_BALLOT_MS : SPY_REVEAL_MS;
  const ballots = room.phase === "reveal" ? room.result?.ballots ?? [] : [];
  const seatNo = (id: string) => room.seats.findIndex((x) => x?.id === id);
  const secs = Math.ceil(left / 1000);
  const myTurn = room.phase === "clue" && room.turn === room.mySeat && !!mine?.alive;
  const canVote = room.phase === "vote" && !!mine?.alive;
  const speaker = room.phase === "clue" ? room.seats[room.turn] : null;
  const nameOf = (id: string) => (id === me ? t("You") : room.seats.find((s) => s?.id === id)?.name ?? room.audience.find((a) => a.id === id)?.name ?? t("Someone"));
  const no = (i: number) => `No.${bn(i + 1)}`;
  const half = Math.ceil(room.size / 2);
  const cols = [room.seats.slice(0, half).map((s, i) => ({ s, i })), room.seats.slice(half).map((s, i) => ({ s, i: i + half }))];
  const showEmoji = (id: string) => emoji && emoji.from === id && Date.now() - emoji.at < 2500;
  const showWord = room.cat !== null && (playing || (room.phase === "over" && (!!room.word || room.iAmSpy)));

  const tapSeat = (s: SpyPlayer | null, i: number) => {
    if (!s) { if (!playing && room.mySeat !== i) send({ type: "spySit", seat: i }); return; }
    if (canVote && s.alive && s.id !== me) send({ type: "spyVote", who: s.id });
  };

  const seatEl = ({ s, i }: { s: SpyPlayer | null; i: number }) => {
    const talking = !!s && v.speaking.has(s.id);
    const pick = canVote && !!s?.alive && s.id !== me;
    const isTurn = room.phase === "clue" && room.turn === i;
    const cls = ["sp-seat", s ? "" : "empty", s && !s.alive ? "out" : "", talking ? "talking" : "", isTurn ? "turn" : "", pick ? "pick" : "",
      room.myVote && room.myVote === s?.id ? "picked" : "", s?.id === me ? "me" : ""].filter(Boolean).join(" ");
    return (
      <button key={i} className={cls} onClick={() => tapSeat(s, i)} disabled={!s ? playing : !pick}>
        <span className="sp-av">
          {s ? <Avatar id={s.id} name={s.name} size={60} /> : <span className="sp-plus">{playing ? "" : "+"}</span>}
          <i className="sp-no">{bn(i + 1)}</i>
          {s && s.id === room.ownerId && <i className="sp-badge">👑</i>}
          {s && s.id !== room.ownerId && (room.admins.includes(s.id) || (!room.ownerId && s.id === room.hostId)) && <i className="sp-badge">{room.ownerId ? "⭐" : "👑"}</i>}
          {s && !s.connected && <span className="sp-quit">⏲<small>{t("Quit")}</small></span>}
          {s && !s.alive && <span className="sp-outmark">{s.role === "spy" ? "🕵️" : "✖"}</span>}
          {s && s.votes > 0 && <span className="sp-votes">{bn(s.votes)}</span>}
          {s && room.phase === "vote" && s.voted && <span className="sp-voted">✓</span>}
          {s && ballots.some((b) => b.from === s.id) && (() => { const to = ballots.find((b) => b.from === s.id)!.to; const k = to && to !== "skip" ? seatNo(to) : -1;
            return <span className={`sp-ballot ${k < 0 ? "none" : ""}`}>{k >= 0 ? `➜ ${bn(k + 1)}` : to === "skip" ? t("skip") : "—"}</span>; })()}
          {isTurn && <span className="sp-mic">🎙️</span>}
          {s && showEmoji(s.id) && <span className="emoji-pop" key={emoji!.at}>{emoji!.emoji}</span>}
        </span>
        <span className="sp-name">{s ? (s.id === me ? t("You") : s.name) : playing ? "" : t("Sit")}</span>
        {s && s.clues.length > 0 && <span className="sp-clue">{s.clues.map((c) => (c === VOICE_CLUE ? "🎙️" : c ?? "—")).join(" · ")}</span>}
        {s?.role && room.phase === "over" && <span className={`sp-role r-${s.role}`}>{s.role === "spy" ? t("Spy") : t("Civilian")}</span>}
      </button>
    );
  };

  // ---------- the middle of the table ----------
  let middle: ReactNode;
  if (!playing) {
    const won = room.phase === "over" && !!room.winner && mine?.role === room.winner;
    middle = (
      <div className="sp-mid">
        {room.phase === "over" && room.winner && (
          <div className={`sp-result ${won ? "won" : ""}`}>
            {won && <div className="confetti" aria-hidden>{CONFETTI.map((c, i) => <i key={i} style={{ left: `${c.left}%`, background: c.color, animationDelay: `${c.delay}s`, animationDuration: `${c.dur}s`, rotate: `${c.rot}deg` }} />)}</div>}
            <b>{room.winner === "spy" ? t("🕵️ The spy wins!") : t("🎉 The spy was caught!")}</b>
            {room.words && <span>{t("Word: {a}", { a: spyWordText(room.words[0], lang) })}</span>}
            {room.words && <span>{room.words[1] ? t("Spy's word: {b}", { b: spyWordText(room.words[1], lang) }) : t("The spy had no word")}</span>}
            {mine?.role && <span className="small">{won ? t("You won! 🏆") : t("Better luck next time")}</span>}
          </div>
        )}
        <span className="sp-status">{t("{n}/{max} players", { n: bn(seated.length), max: bn(room.size) })}</span>
        {manage
          ? <button className="sp-done" disabled={seated.length < SPY_MIN_PLAYERS} onClick={() => send({ type: "spyStart" })}>
              {seated.length < SPY_MIN_PLAYERS ? t("Need {n} more", { n: bn(SPY_MIN_PLAYERS - seated.length) }) : room.phase === "over" ? t("Play again") : t("START")}
            </button>
          : <span className="sp-hint">{room.mySeat === null ? t("Tap an empty seat to sit") : t("👑 The host will start the game…")}</span>}
        {seated.length < room.size && <button className="sp-invite" onClick={() => setSheet("invite")}>{t("Invite Friends")}</button>}
      </div>
    );
  } else {
    const status = room.phase === "clue"
      ? (myTurn ? t("Your turn to Speak") : t("{no} {name} is speaking", { no: no(room.turn), name: nameOf(speaker?.id ?? "") }))
      : room.phase === "vote"
        ? (canVote ? (room.myVote ? (room.myVote === "skip" ? t("You skipped this vote") : t("You voted for {name}", { name: nameOf(room.myVote) })) : t("Vote! Who is the spy?")) : t("Voting…"))
        : room.result?.stage === "ballots" ? t("Who voted for whom") : t("The votes are in!");
    const waveOn = !!speaker && v.speaking.has(speaker.id);
    middle = (
      <div className="sp-mid">
        <span className="sp-status">{status}</span>
        {!(room.phase === "reveal" && room.result?.stage === "out") && (
          <div className={`sp-clock ${secs <= 5 ? "hurry" : ""}`}>
            <i className="bell l" /><i className="bell r" />
            <svg viewBox="0 0 36 36"><circle cx="18" cy="18" r="16" pathLength={100} style={{ strokeDashoffset: `${100 - (left / total) * 100}` }} /></svg>
            <span>{bn(secs)}<small>s</small></span>
          </div>
        )}
        {room.phase === "reveal" && room.result?.stage === "ballots" && (
          <div className="sp-ballots">
            {ballots.map((b) => {
              const k = b.to && b.to !== "skip" ? seatNo(b.to) : -1;
              return (
                <div key={b.from}>
                  <b>{bn(seatNo(b.from) + 1)}</b> {nameOf(b.from)} <span className="arr">➜</span>{" "}
                  {k >= 0 ? <><b>{bn(k + 1)}</b> {nameOf(b.to!)}</> : <i>{b.to === "skip" ? t("skipped") : t("didn't vote")}</i>}
                </div>
              );
            })}
          </div>
        )}
        {room.phase === "clue" && <div className={`sp-wave ${waveOn ? "on" : ""}`}>{Array.from({ length: 15 }, (_, i) => <b key={i} style={{ animationDelay: `${(i % 5) * 0.09}s` }} />)}</div>}
        {myTurn && !typing && (
          <>
            <button className="sp-done" onClick={() => send({ type: "spyClue", text: VOICE_CLUE })}>{t("DONE")}</button>
            <button className="sp-link" onClick={() => setTyping(true)}>⌨️ {t("Type my clue instead")}</button>
          </>
        )}
        {myTurn && typing && (
          <form className="sp-clue-form" onSubmit={(e) => { e.preventDefault(); if (clue.trim()) send({ type: "spyClue", text: clue.trim() }); }}>
            <input value={clue} autoFocus onChange={(e) => setClue(e.target.value)} maxLength={SPY_CLUE_MAX} placeholder={t("A short clue, not the word itself…")} />
            <button className="sp-done small" disabled={!clue.trim()}>{t("Send")}</button>
          </form>
        )}
        {canVote && <button className={`sp-skip ${room.myVote === "skip" ? "on" : ""}`} onClick={() => send({ type: "spyVote", who: "skip" })}>{t("Skip vote")}</button>}
        {!mine && <span className="sp-hint">👀 {t("You're watching")}</span>}
        {mine && !mine.alive && <span className="sp-hint">👻 {t("You're out. Watch and chat!")}</span>}
      </div>
    );
  }

  const out = room.result?.out ? room.seats.find((s) => s?.id === room.result!.out) ?? null : null;

  return (
    <div className="spy2">
      <div className="sp-rays" aria-hidden />
      <header className="sp-top">
        <div className="sp-top-l">
          <button className="sp-icon" onClick={() => setSheet("menu")} aria-label={t("Menu")}>☰</button>
          {playing && room.phase !== "reveal" && <div className="sp-timer">⏰ {bn(secs)}s</div>}
        </div>
        <div className="sp-plaque">
          <i className="screw a" /><i className="screw b" />
          <b>{t("Who is the spy?")} 🤔</b>
          <div className="sp-plaque-in">
            {showWord ? (
              <>
                <span>{t("Category")}: <b>{spyCatText(room.cat!, lang)}</b></span>
                <span className="sp-myword">{room.iAmSpy ? t("You are the SPY! (no word)") : room.word ? t("My word: {w}", { w: spyWordText(room.word, lang) }) : t("Watching")}</span>
              </>
            ) : (
              <>
                <span><b>{room.name}</b></span>
                <span className="sp-myword">{t("Room")} {room.code}{room.locked ? " 🔒" : ""} · {room.mode === "blank" ? t("Blank") : t("Classic")}</span>
              </>
            )}
          </div>
        </div>
        <div className="sp-top-r">
          {manage && <button className="sp-icon" onClick={() => setSheet("settings")} aria-label={t("Settings")}>⚙️</button>}
          <button className="sp-icon" onClick={() => setSheet("people")} aria-label={t("Players")}>👥{room.audience.length > 0 && <i className="sp-count">{bn(room.audience.length)}</i>}</button>
          <button className="sp-icon" onClick={() => setSheet("help")} aria-label={t("Rules")}>?</button>
        </div>
      </header>
      {playing && <div className="sp-round">{t("Round {n}", { n: bn(room.round) })}</div>}

      <div className={`sp-table n${room.size}`}>
        <div className="sp-col">{cols[0].map(seatEl)}</div>
        {middle}
        <div className="sp-col">{cols[1].map(seatEl)}</div>
      </div>

      <div className="sp-log" ref={logBox}>
        {room.log.map((l, i) => <LogLine key={i} l={l} me={me} />)}
      </div>

      <div className="sp-bottom">
        {chatOpen ? (
          <form className="sp-chatbar" onSubmit={(e) => { e.preventDefault(); if (text.trim()) { send({ type: "spyChat", text: text.trim() }); setText(""); } }}>
            <input value={text} autoFocus onChange={(e) => setText(e.target.value)} maxLength={200} placeholder={t("Type…")} />
            <button className="sp-round-btn" disabled={!text.trim()} aria-label={t("Send")}>➤</button>
            <button type="button" className="sp-round-btn" onClick={() => setChatOpen(false)} aria-label={t("Close")}>✕</button>
          </form>
        ) : (
          <>
            <button className="sp-round-btn" onClick={() => setEmojiOpen((o) => !o)} aria-label={t("Emoji")}>😊</button>
            <button className="sp-round-btn" onClick={() => { setChatOpen(true); setEmojiOpen(false); }} aria-label={t("Chat")}>💬</button>
          </>
        )}
      </div>
      {emojiOpen && (
        <div className="emoji-bar sp-emojis">
          {CHESS_EMOJIS.map((e) => <button key={e} onClick={() => { send({ type: "spyEmoji", emoji: e }); setEmojiOpen(false); }}>{e}</button>)}
        </div>
      )}

      {room.phase === "reveal" && room.result?.stage === "out" && (
        <div className="spy-reveal">
          <div className={`spy-reveal-card ${out ? (out.role === "spy" ? "caught" : "miss") : "tie"}`}>
            {out ? (
              <>
                <Avatar id={out.id} name={out.name} size={72} />
                <h2>{t("{no} {name} is out!", { no: no(room.seats.indexOf(out)), name: nameOf(out.id) })}</h2>
                <p>{out.role === "spy" ? t("…and was a SPY! 🕵️") : t("…and was NOT the spy 😬")}</p>
              </>
            ) : (
              <>
                <span className="spy-reveal-ic">🤝</span>
                <h2>{t("Nobody is out")}</h2>
                <p>{t("It's a tie or everyone skipped.")}</p>
              </>
            )}
          </div>
        </div>
      )}

      {sheet && sheet !== "invite" && (
        <div className="sheet-backdrop sp-backdrop" onClick={() => setSheet(null)}>
          <div className="sp-sheet" onClick={(e) => e.stopPropagation()}>
            <button className="sp-sheet-x" onClick={() => setSheet(null)} aria-label={t("Close")}>✕</button>
            {sheet === "menu" && <MenuSheet room={room} me={me} send={send} playing={playing} onInvite={() => setSheet("invite")} onClose={() => setSheet(null)} />}
            {sheet === "people" && <PeopleSheet room={room} me={me} send={send} playing={playing} />}
            {sheet === "settings" && <SettingsSheet room={room} send={send} playing={playing} onClose={() => setSheet(null)} />}
            {sheet === "help" && <><h3>{t("How to play")}</h3><SpyRules /></>}
          </div>
        </div>
      )}
      {sheet === "invite" && (
        <InviteSheet friends={friends} game="🕵️ Who is Spy" busy={[...seated.map((p) => p.id), ...room.audience.map((a) => a.id)]} invited={invited}
          onInvite={(id) => { send({ type: "invite", to: id }); setInvited((s) => new Set(s).add(id)); }} onClose={() => setSheet(null)} />
      )}
    </div>
  );
}

function LogLine({ l, me }: { l: SpyLog; me: string }) {
  if (l.k === "chat") {
    return (
      <div className={`sp-line k-chat ${l.from === me ? "mine" : ""}`}>
        {l.seat ? <i className="sp-lno">{bn(l.seat)}</i> : <i className="sp-lno watch">👀</i>}
        <b>{l.from === me ? t("You") : l.name}:</b> {l.text}
      </div>
    );
  }
  const vars: Record<string, string | number> = { ...l.vars };
  if (typeof vars.what === "string") vars.what = vars.what.split(", ").map((w) => { const n = /^(\d+) seats$/.exec(w); return n ? t("{n} seats", { n: bn(Number(n[1])) }) : t(w); }).join(", ");
  if (typeof vars.who === "string") vars.who = vars.who.replace(/No\.(\d+)/g, (_, n: string) => `No.${bn(Number(n))}`);
  for (const k of ["n", "seat", "s"]) if (typeof vars[k] === "number") vars[k] = bn(vars[k] as number);
  return (
    <div className={`sp-line k-${l.k}`}>
      <b className="sp-who">{l.k === "sys" ? `🔔 ${t("System")}:` : `🧑‍⚖️ ${t("Judge")}:`}</b> {t(l.text, vars)}
    </div>
  );
}

type SheetProps = { room: SpyView; me: string; send: (m: ClientMessage) => void; playing: boolean };

function MenuSheet({ room, me, send, playing, onInvite, onClose }: SheetProps & { onInvite: () => void; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  return (
    <>
      <h3>{room.name}</h3>
      <button className="sp-menu-row" onClick={() => { void navigator.clipboard?.writeText(room.code); setCopied(true); }}>
        🔑 {t("Room code")}: <b>{room.code}</b> <span className="muted small">{copied ? t("Copied!") : t("Tap to copy")}</span>
      </button>
      <button className="sp-menu-row" onClick={onInvite}>➕ {t("Invite Friends")}</button>
      {!playing && room.mySeat !== null && <button className="sp-menu-row" onClick={() => { send({ type: "spyStand" }); onClose(); }}>🪑 {t("Stand up and watch")}</button>}
      <button className="sp-menu-row danger" onClick={() => {
        const inGame = playing && room.mySeat !== null && room.seats[room.mySeat]?.alive;
        if (inGame && !confirm(t("If you leave, you're out of this game. Leave?"))) return;
        send({ type: "spyLeave" });
      }}>🚪 {t("Leave room")}</button>
      {me === room.ownerId && <p className="small muted">{t("This room is saved for you. Open it again any time from “My rooms”.")}</p>}
    </>
  );
}

function PeopleSheet({ room, me, send, playing }: SheetProps) {
  const owner = me === room.ownerId;
  const boss = owner || room.admins.includes(me) || room.hostId === me;
  const outranks = (id: string) => id !== me && id !== room.ownerId && (owner || !room.admins.includes(id));
  type Person = { id: string; name: string; seat: number | null; connected: boolean };
  const people: Person[] = [
    ...room.seats.flatMap((s, i) => (s ? [{ id: s.id, name: s.name, seat: i, connected: s.connected }] : [])),
    ...room.audience.map((a) => ({ ...a, seat: null })),
  ];
  return (
    <>
      <h3>{t("People in the room")} ({bn(people.length)})</h3>
      <div className="sp-people">
        {people.map((p) => (
          <div key={p.id} className="sp-person">
            <Avatar tap id={p.id} name={p.name} size={40} online={p.connected} />
            <span className="sp-person-info">
              <b>{p.seat !== null ? `${bn(p.seat + 1)}. ` : "👀 "}{p.id === me ? t("You") : p.name}</b>
              <span className="small muted">
                {p.id === room.ownerId ? t("Owner") : room.admins.includes(p.id) ? t("Admin") : p.id === room.hostId ? t("Host") : p.seat === null ? t("Watching") : t("Player")}
              </span>
            </span>
            <span className="sp-person-acts">
              {owner && p.id !== me && (
                <button className="chip" onClick={() => send({ type: "spyAdmin", who: p.id, on: !room.admins.includes(p.id) })}>
                  {room.admins.includes(p.id) ? t("Remove admin") : t("Make admin")}
                </button>
              )}
              {boss && outranks(p.id) && p.seat !== null && !playing && <button className="chip" onClick={() => send({ type: "spyLift", who: p.id })}>{t("Lift up")}</button>}
              {boss && outranks(p.id) && <button className="chip danger" onClick={() => { if (confirm(t("Remove {name} from the room?", { name: p.name }))) send({ type: "spyKick", who: p.id }); }}>{t("Kick")}</button>}
            </span>
          </div>
        ))}
      </div>
    </>
  );
}

function SettingsSheet({ room, send, playing, onClose }: Omit<SheetProps, "me"> & { onClose: () => void }) {
  const [name, setName] = useState(room.name);
  const [visibility, setVisibility] = useState(room.visibility);
  const [lock, setLock] = useState(room.locked);
  const [password, setPassword] = useState("");
  const [mode, setMode] = useState<SpyMode>(room.mode);
  const [size, setSize] = useState(room.size);
  const needPw = lock && !room.locked && !password.trim();
  const save = () => {
    const m: Extract<ClientMessage, { type: "spySettings" }> = { type: "spySettings" };
    if (room.ownerId && name.trim() && name.trim() !== room.name) m.name = name.trim();
    if (visibility !== room.visibility) m.visibility = visibility;
    if (!lock && room.locked) m.password = "";
    if (lock && password.trim()) m.password = password.trim();
    if (!playing && mode !== room.mode) m.mode = mode;
    if (!playing && size !== room.size) m.size = size;
    send(m);
    onClose();
  };
  return (
    <>
      <h3>⚙️ {t("Room settings")}</h3>
      {room.ownerId && <label className="sp-field">{t("Room name")}<input value={name} maxLength={SPY_NAME_MAX} onChange={(e) => setName(e.target.value)} /></label>}
      <div className="sp-field">{t("Who can come in")}
        <div className="seg">
          <button className={visibility === "public" ? "on" : ""} onClick={() => setVisibility("public")}>🌐 {t("Public")}</button>
          <button className={visibility === "private" ? "on" : ""} onClick={() => setVisibility("private")}>🔒 {t("Private (invite only)")}</button>
        </div>
      </div>
      <div className="sp-field">
        <label className="sp-check"><input type="checkbox" checked={lock} onChange={(e) => setLock(e.target.checked)} /> {t("Password lock")}</label>
        {lock && <input value={password} maxLength={SPY_PASSWORD_MAX} onChange={(e) => setPassword(e.target.value)} placeholder={room.locked ? t("New password (leave empty to keep)") : t("Password")} />}
      </div>
      <div className="sp-field">{t("Mode")}{playing && <span className="small muted"> · {t("change after this game")}</span>}
        <div className="seg">
          <button disabled={playing} className={mode === "classic" ? "on" : ""} onClick={() => setMode("classic")}>{t("Classic")}</button>
          <button disabled={playing} className={mode === "blank" ? "on" : ""} onClick={() => setMode("blank")}>{t("Blank")}</button>
        </div>
        <span className="small muted">{mode === "classic" ? t("The spy gets a similar word and doesn't know they're the spy.") : t("The spy gets no word, but knows they're the spy.")}</span>
      </div>
      <div className="sp-field">{t("Players")}
        <div className="seg">
          {Array.from({ length: SPY_MAX_PLAYERS - SPY_MIN_PLAYERS + 1 }, (_, i) => SPY_MIN_PLAYERS + i).map((n) => (
            <button key={n} disabled={playing} className={size === n ? "on" : ""} onClick={() => setSize(n)}>{bn(n)}</button>
          ))}
        </div>
      </div>
      <p className="small muted">{room.ownerId ? t("To add or remove admins, open 👥.") : t("Admins are only in rooms you create (10 coins). This is a free quick-match room.")}</p>
      <button className="btn primary big" disabled={needPw} onClick={save}>{t("Save")}</button>
    </>
  );
}
