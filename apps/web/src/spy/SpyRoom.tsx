// A Who is Spy game: my secret word, everyone's clues, the vote and the reveal.
import { useEffect, useRef, useState } from "react";
import { CHESS_EMOJIS, SPY_CLUE_MAX, SPY_CLUE_MS, SPY_MAX_PLAYERS, SPY_MIN_PLAYERS, SPY_REVEAL_MS, SPY_VOTE_MS, spyWordText, type ClientMessage, type Friend, type SpyView } from "@game/shared";
import { Avatar } from "../tabs/Avatar";
import { bn } from "../bn";
import { InviteSheet } from "../game/InviteSheet";
import { WaitStage } from "../game/WaitStage";
import { CONFETTI, sfx, sfx2 } from "../game/sfx";
import { lang, t } from "../i18n";
import { useVoice } from "../voice/useVoice";

/** The clue saved when the player said their clue out loud instead of typing it. */
const VOICE_CLUE = "🎙️";
const showClue = (c: string) => (c === VOICE_CLUE ? t("🎙️ said it out loud") : `“${c}”`);

type Emoji = { from: string; emoji: string; at: number } | null;
type Props = { room: SpyView; me: string; send: (m: ClientMessage) => void; friends: Friend[]; emoji: Emoji };

export function SpyRoom({ room, me, send, friends, emoji }: Props) {
  const [chatOpen, setChatOpen] = useState(false);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [invited, setInvited] = useState<Set<string>>(new Set());
  const [seenChat, setSeenChat] = useState(room.chat.length);
  const [hidden, setHidden] = useState(false);
  const v = useVoice();
  const [clue, setClue] = useState("");
  const [, tick] = useState(0);
  const got = useRef(Date.now());
  const prev = useRef(room);
  useEffect(() => { const i = setInterval(() => tick((n) => n + 1), 200); return () => clearInterval(i); }, []);
  useEffect(() => { if (chatOpen) setSeenChat(room.chat.length); }, [chatOpen, room.chat.length]);
  useEffect(() => {
    got.current = Date.now();
    const p = prev.current;
    prev.current = room;
    const myIdx = room.players.findIndex((x) => x.id === me);
    if (room.phase === "clue" && room.turn === myIdx && (p.phase !== "clue" || p.turn !== room.turn)) sfx2.turn();
    if (room.phase === "vote" && p.phase !== "vote") sfx2.turn();
    if (room.phase === "reveal" && p.phase !== "reveal") (room.result?.out ? sfx.capture : sfx.move)();
    if (room.phase === "over" && p.phase !== "over") sfx.win();
    if (room.phase === "clue" && p.phase !== "clue") setClue("");
  }, [room, me]);

  const meP = room.players.find((p) => p.id === me);
  const myIdx = room.players.findIndex((p) => p.id === me);
  const playing = room.phase === "clue" || room.phase === "vote" || room.phase === "reveal";
  const nameOf = (id: string) => (id === me ? t("You") : room.players.find((p) => p.id === id)?.name ?? t("Someone"));
  const myWord = room.word ? spyWordText(room.word, lang) : "";
  const left = Math.max(0, room.left - (Date.now() - got.current));
  const total = room.phase === "clue" ? SPY_CLUE_MS : room.phase === "vote" ? SPY_VOTE_MS : SPY_REVEAL_MS;
  const showEmoji = (id: string) => emoji && emoji.from === id && Date.now() - emoji.at < 2500;
  const unread = room.chat.length - seenChat;

  const inviteSheet = inviteOpen && (
    <InviteSheet friends={friends} game="🕵️ Who is Spy" busy={room.players.map((p) => p.id)} invited={invited}
      onInvite={(id) => { send({ type: "invite", to: id }); setInvited((s) => new Set(s).add(id)); }} onClose={() => setInviteOpen(false)} />
  );

  if (!playing) {
    const n = room.players.length;
    const slots = Math.min(SPY_MAX_PLAYERS, Math.max(SPY_MIN_PLAYERS, n + (n < SPY_MAX_PLAYERS ? (n % 2 === 0 ? 2 : 1) : 0)));
    const seats = Array.from({ length: slots }, (_, i) => room.players[i] ?? null);
    const won = room.winner && meP?.role === room.winner;
    const spies = room.players.filter((p) => p.role === "spy").map((p) => nameOf(p.id)).join(t(" & "));
    return (
      <>
        <WaitStage icon="🕵️" game="Who is Spy" mode={`${room.visibility === "public" ? t("Open to all") : t("Private")} · ${t("Free")}`}
          code={room.code} hostId={room.hostId} me={me} seats={seats} chat={room.chat} emoji={emoji}
          onChat={(text) => send({ type: "spyChat", text })} onEmoji={(e) => send({ type: "spyEmoji", emoji: e })}
          onLeave={() => send({ type: "spyLeave" })}
          onInvite={n < SPY_MAX_PLAYERS ? () => setInviteOpen(true) : undefined}
          banner={room.phase === "over" && room.winner ? (
            <div className={`stage-winner spy-over ${won ? "won" : ""}`}>
              {won && (
                <div className="confetti" aria-hidden>
                  {CONFETTI.map((c, i) => <i key={i} style={{ left: `${c.left}%`, background: c.color, animationDelay: `${c.delay}s`, animationDuration: `${c.dur}s`, rotate: `${c.rot}deg` }} />)}
                </div>
              )}
              <b>{room.winner === "spy" ? t("🕵️ The spy wins!") : t("🎉 The spy was caught!")} {won ? t("You won! 🏆") : ""}</b>
              <span className="small">{t("Spy: {names}", { names: spies })}</span>
              {room.words && <span className="small">{t("Word: {a} · Spy's word: {b}", { a: spyWordText(room.words[0], lang), b: spyWordText(room.words[1], lang) })}</span>}
            </div>
          ) : undefined}
          action={room.hostId === me
            ? <button className="pill-btn yellow" disabled={n < SPY_MIN_PLAYERS} onClick={() => send({ type: "spyStart" })}>
                {n < SPY_MIN_PLAYERS ? t("Need {n} more", { n: SPY_MIN_PLAYERS - n }) : room.phase === "over" ? t("Play again") : t("Start")}
              </button>
            : <div className="pill-note">{t("👑 The host will start the game…")}</div>} />
        {inviteSheet}
      </>
    );
  }

  const speaker = room.players[room.turn];
  const myTurn = room.phase === "clue" && room.turn === myIdx && !!meP?.alive;
  const canVote = room.phase === "vote" && !!meP?.alive;
  const votedFor = room.myVote;
  const aliveCount = room.players.filter((p) => p.alive).length;
  const votedCount = room.players.filter((p) => p.alive && p.voted).length;
  const phaseText = room.phase === "clue"
    ? (myTurn ? (v.mic ? t("🎙️ Your turn: say your clue, then tap Done") : t("✍️ Your turn: describe your word")) : t("⏳ {name} is giving a clue…", { name: nameOf(speaker?.id ?? "") }))
    : room.phase === "vote" ? t("🗳️ Vote: who is the spy?") : t("📣 The votes are in!");

  return (
    <div className="spy-screen">
      <div className="spy-top">
        <button className="icon-btn" onClick={() => {
          if (!confirm(t("If you leave, you're out of this game. Leave?"))) return;
          send({ type: "spyLeave" });
        }} aria-label={t("Leave")}>←</button>
        <b>🕵️ Who is Spy</b>
        <span className="spy-round">{t("Round {n}", { n: room.round })}</span>
        <button className="icon-btn chat-btn" onClick={() => { setChatOpen((o) => !o); setEmojiOpen(false); }} aria-label={t("Chat")}>
          💬{unread > 0 && !chatOpen && <span className="badge">{bn(unread)}</span>}
        </button>
      </div>

      <button className={`spy-card ${hidden ? "hidden" : ""} ${meP?.alive ? "" : "out"}`} onClick={() => setHidden((h) => !h)}>
        <span className="spy-card-label">{t("Your word")}</span>
        <b className="spy-card-word">{hidden ? "• • •" : myWord}</b>
        <span className="spy-card-hint">{hidden ? t("Tap to show") : t("Tap to hide · one player has a different word")}</span>
      </button>

      <div className={`spy-phase ph-${room.phase}`}>
        <span>{phaseText}</span>
        {room.phase === "vote" && <span className="small">{t("{n}/{max} voted", { n: votedCount, max: aliveCount })}</span>}
        <i className="spy-timer" style={{ width: `${(left / total) * 100}%` }} />
      </div>

      <div className={`spy-players n${room.players.length}`}>
        {room.players.map((p, i) => {
          const speaking = room.phase === "clue" && room.turn === i;
          const pick = canVote && p.alive && p.id !== me;
          const last = p.clues.length ? p.clues[p.clues.length - 1] : undefined;
          const spokeNow = p.clues.length === room.round;
          return (
            <button key={p.id} disabled={!pick} onClick={() => pick && send({ type: "spyVote", who: p.id })}
              className={`spy-p ${v.speaking.has(p.id) ? "talking" : ""} ${p.alive ? "" : "out"} ${speaking ? "speaking" : ""} ${pick ? "pickable" : ""} ${votedFor === p.id ? "picked" : ""}`}>
              <span className="spy-av">
                <Avatar id={p.id} name={p.name} size={46} online={p.connected} />
                {speaking && <svg className="spy-ring" viewBox="0 0 36 36"><circle cx="18" cy="18" r="16" pathLength={100} style={{ strokeDashoffset: `${100 - (left / total) * 100}` }} /></svg>}
                {showEmoji(p.id) && <span className="emoji-pop" key={emoji!.at}>{emoji!.emoji}</span>}
              </span>
              <span className="spy-p-info">
                <b>{p.id === me ? t("You") : p.name}{p.id === room.hostId ? " 👑" : ""}</b>
                {!p.alive
                  ? <span className={`spy-role r-${p.role}`}>{p.role === "spy" ? t("🕵️ Spy") : t("🙂 Civilian")}</span>
                  : speaking ? <span className="spy-typing"><i /><i /><i /></span>
                  : <span className={`spy-clue ${spokeNow ? "new" : ""} ${last == null || !spokeNow ? "none" : ""}`}>
                      {!spokeNow ? (p.clues.length ? showClue(last ?? "—") : t("waiting…")) : last === null ? t("(no clue)") : showClue(last!)}
                    </span>}
                {p.clues.length > 1 && <span className="spy-old">{p.clues.slice(0, -1).map((c) => (c === VOICE_CLUE ? "🎙️" : c ?? "—")).join(" · ")}</span>}
              </span>
              {room.phase === "vote" && p.voted && <span className="spy-check">✓</span>}
              {votedFor === p.id && <span className="spy-mark">🎯</span>}
            </button>
          );
        })}
      </div>

      <div className="spy-bottom">
        {myTurn ? (
          <form className="spy-clue-form" onSubmit={(e) => { e.preventDefault(); if (clue.trim()) send({ type: "spyClue", text: clue.trim() }); }}>
            <input value={clue} autoFocus onChange={(e) => setClue(e.target.value)} maxLength={SPY_CLUE_MAX} placeholder={t("A short clue, not the word itself…")} />
            {clue.trim() || !v.mic
              ? <button className="pill-btn yellow small-pill" disabled={!clue.trim()}>{t("Send")}</button>
              : <button type="button" className="pill-btn yellow small-pill" onClick={() => send({ type: "spyClue", text: VOICE_CLUE })}>{t("🎙️ Done")}</button>}
          </form>
        ) : canVote ? (
          <div className="spy-vote-bar">
            <span>{votedFor ? (votedFor === "skip" ? t("You skipped this vote") : t("You voted for {name}", { name: nameOf(votedFor) })) : t("Tap a player to vote")}</span>
            <button className={`pill-btn white small-pill ${votedFor === "skip" ? "on" : ""}`} onClick={() => send({ type: "spyVote", who: "skip" })}>{t("Skip")}</button>
          </div>
        ) : !meP?.alive ? (
          <div className="spy-note">{t("👻 You're out. Watch and chat!")}</div>
        ) : null}
        <div className="spy-tools">
          <button className="btn glass emoji-btn" onClick={() => { setEmojiOpen((o) => !o); setChatOpen(false); }} aria-label={t("Emoji")}>😊</button>
        </div>
      </div>

      {room.phase === "reveal" && room.result && (
        <div className="spy-reveal">
          <div className={`spy-reveal-card ${room.result.out ? (room.players.find((p) => p.id === room.result!.out)?.role === "spy" ? "caught" : "miss") : "tie"}`}>
            {room.result.out ? (() => {
              const o = room.players.find((p) => p.id === room.result!.out);
              return (
                <>
                  <Avatar id={o?.id} name={o?.name ?? "?"} size={72} />
                  <h2>{t("{name} is out!", { name: nameOf(room.result!.out!) })}</h2>
                  <p>{o?.role === "spy" ? t("…and was a SPY! 🕵️") : t("…and was NOT the spy 😬")}</p>
                </>
              );
            })() : (
              <>
                <span className="spy-reveal-ic">🤝</span>
                <h2>{t("Nobody is out")}</h2>
                <p>{t("It's a tie or everyone skipped.")}</p>
              </>
            )}
            <div className="spy-tally">
              {Object.entries(room.result.tally).sort((a, b) => b[1] - a[1]).map(([id, n]) => (
                <span key={id}>{id === "skip" ? t("Skip") : nameOf(id)} <b>{bn(n)}</b></span>
              ))}
            </div>
          </div>
        </div>
      )}

      {emojiOpen && (
        <div className="emoji-bar">
          {CHESS_EMOJIS.map((e) => <button key={e} onClick={() => { send({ type: "spyEmoji", emoji: e }); setEmojiOpen(false); }}>{e}</button>)}
        </div>
      )}
      {chatOpen && <SpyChat room={room} me={me} send={send} onClose={() => setChatOpen(false)} />}
      {inviteSheet}
    </div>
  );
}

function SpyChat({ room, me, send, onClose }: { room: SpyView; me: string; send: (m: ClientMessage) => void; onClose: () => void }) {
  const [text, setText] = useState("");
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [room.chat.length]);
  return (
    <div className="chess-chat glass-card rong-chat">
      <div className="chess-chat-head"><b>{t("Game chat")}</b><button className="icon-btn small-x" onClick={onClose} aria-label={t("Close")}>✕</button></div>
      <div className="chess-chat-lines">
        {room.chat.length === 0 && <span className="muted small">{t("No messages yet")}</span>}
        {room.chat.map((c, i) => (
          <div key={i} className={`cline ${c.from === me ? "mine" : ""}`}><b>{c.from === me ? t("You") : c.name}:</b> {c.text}</div>
        ))}
        <div ref={end} />
      </div>
      <form className="composer" onSubmit={(e) => { e.preventDefault(); if (text.trim()) { send({ type: "spyChat", text: text.trim() }); setText(""); } }}>
        <input value={text} onChange={(e) => setText(e.target.value)} maxLength={200} placeholder={t("Type…")} />
        <button className="send" disabled={!text.trim()}>➤</button>
      </form>
    </div>
  );
}
