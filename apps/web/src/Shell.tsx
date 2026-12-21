// The signed-in app: top bar (profile, coins, notifications), an ad slot,
// the current tab, and the bottom menu. It owns the one connection to the server.
import { sfx, sfx2 } from "./game/sfx";
import { pushSay } from "./rong/say";
import { openProfile, ProfileSheet, useProfileWanted } from "./tabs/ProfileSheet";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import type { GameKind, PublicRong, RongView, PublicSpy, SpyView, MySpyRoom, FriendWhere, ChessView, PublicChess, PublicSholo, SholoView, ClientMessage, PlayerCard, DirectMessage, Friend, Group, GroupMessage, Notice, Player, PublicRoom, RoomView, ServerMessage } from "@game/shared";
import { connect, type Status } from "./connection";
import { currentToken } from "./supabase";
import { Room } from "./game/Room";
import { LudoLobby } from "./screens/LudoLobby";
import { ChessLobby } from "./chess/ChessLobby";
import { ChessRoom } from "./chess/ChessRoom";
import { SholoLobby } from "./sholo/SholoLobby";
import { SholoRoom } from "./sholo/SholoRoom";
import { RongLobby } from "./rong/RongLobby";
import { RongRoom } from "./rong/RongRoom";
import { SpyLobby, SpyPassword } from "./spy/SpyLobby";
import { SpyRoom } from "./spy/SpyRoom";
import { voice } from "./voice/rtc";
import { VoiceDock } from "./voice/VoiceDock";
import { emojiSound } from "./game/emojiSound";
import { SoundUnlock } from "./Permissions";
import { PlayTab } from "./tabs/PlayTab";
import { ChatList, Conversation, GroupAvatar } from "./tabs/ChatTab";
import { MeTab } from "./tabs/MeTab";
import { EventTab, TaskTab } from "./tabs/Soon";
import { Avatar, avatarChanged } from "./tabs/Avatar";
import { toBase64 } from "./tabs/voice";
import { PICTURE_MAX_FILE, shrinkChatPicture, shrinkPicture } from "./tabs/picture";
import { addRecent } from "./recent";
import { bn } from "./bn";
import { num, t } from "./i18n";

export type Tab = "task" | "event" | "play" | "chat" | "me";
// "ulta kore": the menu reads right to left from "Me" — Play sits in the middle.
const TABS: { id: Tab; icon: string; label: string }[] = [
  { id: "task", icon: "📋", label: t("Tasks") },
  { id: "event", icon: "🎉", label: t("Events") },
  { id: "play", icon: "🎮", label: t("Play") },
  { id: "chat", icon: "💬", label: t("Chat") },
  { id: "me", icon: "👤", label: t("Me") },
];

type Toast = { id: number; ms: number; notice?: Notice; sent?: { id: string; name: string; game: string } };
const GAME_NAME: Record<string, string> = { ludo: t("Ludo"), chess: t("Chess"), sholo: t("Sholo Guti"), rong: t("Rongberong"), spy: "Who is Spy" };
const GAME_ART: Record<string, string> = { ludo: "🎲", chess: "♞", sholo: "⚫", rong: "🎴", spy: "🕵️" };

export function Shell({ name, loggedIn, onLogout }: { name: string; loggedIn: boolean; onLogout: () => void }) {
  const [status, setStatus] = useState<Status>("offline");
  // only warn after a few seconds offline (a quick reconnect needs no message)
  const [offlineLong, setOfflineLong] = useState(false);
  const isOnline = status === "online";
  useEffect(() => {
    if (isOnline) { setOfflineLong(false); return; }
    const tm = setTimeout(() => setOfflineLong(true), 3000);
    return () => clearTimeout(tm);
  }, [isOnline]);
  const [me, setMe] = useState<Player | null>(null);
  const [coins, setCoins] = useState<number | null>(null);
  const [walletOn, setWalletOn] = useState(false);
  const [playerNo, setPlayerNo] = useState<number | null>(null);
  const [online, setOnline] = useState<Player[]>([]);
  const [publicRooms, setPublicRooms] = useState<PublicRoom[]>([]);
  const [room, setRoom] = useState<RoomView | null>(null);
  const [unread, setUnread] = useState<Record<string, number>>({});
  const [friends, setFriends] = useState<Friend[]>([]);
  const [results, setResults] = useState<{ id: string; name: string; playerNo: number }[] | null>(null);
  const [dms, setDms] = useState<Record<string, DirectMessage[]>>({});
  const [groups, setGroups] = useState<Group[]>([]);
  const [groupMsgs, setGroupMsgs] = useState<Record<string, GroupMessage[]>>({});
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [notices, setNotices] = useState<{ notice: Notice; at: number; seen: boolean }[]>([]);
  const [bellOpen, setBellOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pictureBusy, setPictureBusy] = useState(false);
  const [tab, setTab] = useState<Tab>("play");
  const [game, setGame] = useState<GameKind | null>(null);
  const [sholoRoom, setSholoRoom] = useState<SholoView | null>(null);
  const [publicSholo, setPublicSholo] = useState<PublicSholo[]>([]);
  const [rongRoom, setRongRoom] = useState<RongView | null>(null);
  const [publicRong, setPublicRong] = useState<PublicRong[]>([]);
  const [spyRoom, setSpyRoom] = useState<SpyView | null>(null);
  const [publicSpy, setPublicSpy] = useState<PublicSpy[]>([]);
  const [spyMine, setSpyMine] = useState<MySpyRoom[]>([]);
  const [spyPw, setSpyPw] = useState<{ code: string; name: string } | null>(null);
  const [friendsWhere, setFriendsWhere] = useState<Record<string, FriendWhere>>({});
  const [chessRoom, setChessRoom] = useState<ChessView | null>(null);
  const [publicChess, setPublicChess] = useState<PublicChess[]>([]);
  const [chessEmoji, setChessEmoji] = useState<{ from: string; emoji: string; at: number } | null>(null);
  const [chatWith, setChatWith] = useState<string | null>(null);
  const conn = useRef<ReturnType<typeof connect> | null>(null);
  const openChat = useRef<string | null>(null);
  openChat.current = tab === "chat" ? chatWith : null;
  const onChatTab = useRef(false);
  onChatTab.current = tab === "chat";
  const [profileWant, closeProfile] = useProfileWanted();
  const [profileCard, setProfileCard] = useState<PlayerCard | null>(null);
  const [myCard, setMyCard] = useState<PlayerCard | null>(null);
  const meRef = useRef<Player | null>(null);
  meRef.current = me;

  const notify = (notice: Notice) => {
    setNotices((n) => [{ notice, at: Date.now(), seen: false }, ...n].slice(0, 30));
    if ((notice.kind === "message" || notice.kind === "groupMessage") && onChatTab.current) return; // the chat list / open chat already shows it
    pushToast({ notice, ms: notice.kind === "invite" ? 15000 : 5000 });
  };
  const pushToast = (toast: Omit<Toast, "id">) => {
    const id = Date.now() + Math.random();
    setToasts((all) => [...all.slice(-2), { id, ...toast }]);
    setTimeout(() => setToasts((all) => all.filter((x) => x.id !== id)), toast.ms);
  };
  const friendsRef = useRef<Friend[]>([]);
  friendsRef.current = friends;

  useEffect(() => {
    const onMessage = (m: ServerMessage) => {
      switch (m.type) {
        case "welcome": setMe(m.you); setOnline(m.online); setCoins(m.coins); setWalletOn(m.wallet); setError(null); voice.setMe(m.you.id); voice.rejoin(); break;
        case "voicePeers": case "rtcSignal": voice.handle(m); break;
        case "presence": setOnline(m.online); break;
        case "coins": setCoins(m.coins); break;
        case "publicRooms": setPublicRooms(m.rooms); break;
        case "room": setRoom(m.room); setError(null); break;
        case "profile": setPlayerNo(m.playerNo); break;
        case "profileCard": setProfileCard(m.card); if (m.card.id === meRef.current?.id) setMyCard(m.card); break;
        case "you": setMe(m.you); break;
        case "friends": setFriends(m.friends); break;
        case "searchResults": setResults(m.players); break;
        case "dm": {
          const other = m.message.from === meRef.current?.id ? m.message.to : m.message.from;
          setDms((d) => ({ ...d, [other]: [...(d[other] ?? []), m.message].slice(-100) }));
          if (m.message.from !== meRef.current?.id && openChat.current !== other) setUnread((u) => ({ ...u, [other]: (u[other] ?? 0) + 1 }));
          break;
        }
        case "dmHistory": setDms((d) => ({ ...d, [m.with]: m.messages })); break;
        case "notify": notify(m.notice); break;
        case "inviteSent": {
          const f = friendsRef.current.find((x) => x.id === m.to);
          pushToast({ sent: { id: m.to, name: f?.name ?? t("Friend"), game: m.game }, ms: 4000 });
          break;
        }
        case "groups": setGroups(m.groups); break;
        case "chess": setChessRoom(m.room); if (m.room) setError(null); break;
        case "publicChess": setPublicChess(m.rooms); break;
        case "ludoEmoji": setChessEmoji({ from: m.from, emoji: m.emoji, at: Date.now() }); emojiSound(m.emoji); break;
        case "chessEmoji": setChessEmoji({ from: m.from, emoji: m.emoji, at: Date.now() }); emojiSound(m.emoji); break;
        case "sholo": setSholoRoom(m.room); if (m.room) setError(null); break;
        case "publicSholo": setPublicSholo(m.rooms); break;
        case "rong": setRongRoom(m.room); if (m.room) setError(null); break;
        case "publicRong": setPublicRong(m.rooms); break;
        case "rongSay": pushSay(m); sfx2.draw(); break;
        case "rongEmoji": setChessEmoji({ from: m.from, emoji: m.emoji, at: Date.now() }); emojiSound(m.emoji); break;
        case "spy": setSpyRoom(m.room); if (m.room) { setError(null); setSpyPw(null); } break;
        case "spyMyRooms": setSpyMine(m.rooms); break;
        case "spyNeedPassword": setSpyPw({ code: m.code, name: m.name }); break;
        case "friendsWhere": setFriendsWhere(m.where); break;
        case "publicSpy": setPublicSpy(m.rooms); break;
        case "spyEmoji": setChessEmoji({ from: m.from, emoji: m.emoji, at: Date.now() }); emojiSound(m.emoji); break;
        case "sholoEmoji": setChessEmoji({ from: m.from, emoji: m.emoji, at: Date.now() }); emojiSound(m.emoji); break;
        case "avatarSaved": setPictureBusy(false); if (meRef.current) avatarChanged(meRef.current.id); break;
        case "groupHistory": setGroupMsgs((d) => ({ ...d, [m.group]: m.messages })); break;
        case "groupMessage": {
          const key = "g:" + m.group;
          setGroupMsgs((d) => (d[m.group] ? { ...d, [m.group]: [...d[m.group], m.message].slice(-150) } : d));
          if (m.message.from !== meRef.current?.id && openChat.current !== key) setUnread((u) => ({ ...u, [key]: (u[key] ?? 0) + 1 }));
          break;
        }
        case "error": setPictureBusy(false); setError(t(m.message)); setTimeout(() => setError(null), 4000); break;
      }
    };
    const c = connect(name, () => (loggedIn ? currentToken() : Promise.resolve(undefined)), onMessage, setStatus);
    conn.current = c;
    voice.setSend(c.send);
    const pinger = setInterval(() => c.send({ type: "ping", t: Date.now() }), 15000);
    return () => { clearInterval(pinger); voice.setRoom(null); c.close(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [name, loggedIn]);

  const send = (m: ClientMessage) => conn.current?.send(m);

  // anything marked with data-pid (a player's picture or name) opens that player's profile
  useEffect(() => {
    const onTap = (e: MouseEvent) => {
      const el = (e.target as Element | null)?.closest?.("[data-pid]");
      if (!el) return;
      e.preventDefault(); e.stopPropagation();
      openProfile(el.getAttribute("data-pid")!, el.getAttribute("data-pname") ?? "");
    };
    document.addEventListener("click", onTap, true);
    return () => document.removeEventListener("click", onTap, true);
  }, []);
  // my own wins, for the Me tab
  useEffect(() => {
    if (tab === "me" && me && status === "online") send({ type: "profileGet", userId: me.id });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, me?.id, status]);
  useEffect(() => {
    if (!profileWant || profileWant.id.startsWith("bot-")) return;
    setProfileCard(null);
    send({ type: "profileGet", userId: profileWant.id });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profileWant?.id]);
  const flash = (text: string) => { setError(text); setTimeout(() => setError(null), 4000); };

  const sendVoice = async (target: { to: string } | { group: string }, blob: Blob, ms: number) => {
    const mime = blob.type as "audio/webm";
    send({ type: "voiceSend", ...target, mime, ms: Math.round(ms), data: await toBase64(blob) });
  };
  const sendPic = async (target: { to: string } | { group: string }, file: File) => {
    if (!file.type.startsWith("image/")) return flash(t("Only pictures and screenshots can be sent"));
    if (file.size > 15 * 1024 * 1024) return flash(t("That picture is too big"));
    try {
      const { blob, mime } = await shrinkChatPicture(file);
      send({ type: "picSend", ...target, mime, data: await toBase64(blob) });
    } catch { flash(t("Couldn't send that picture, try another one")); }
  };
  const setPicture = async (file: File) => {
    if (!file.type.startsWith("image/")) return flash(t("Only pictures can be used"));
    if (file.size > PICTURE_MAX_FILE) return flash(t("Pictures over 5 MB can't be used"));
    setPictureBusy(true);
    try {
      const { blob, mime } = await shrinkPicture(file);
      send({ type: "avatarSet", mime, data: await toBase64(blob) });
    } catch { setPictureBusy(false); flash(t("Couldn't open that picture, try another")); }
  };

  // remember finished games for "recent games"
  const lastOver = useRef<string | null>(null);
  useEffect(() => {
    const g = room?.game;
    if (!room || !g || g.phase !== "over" || !me) return;
    const key = `${room.code}-${g.counter}`;
    if (lastOver.current === key) return;
    lastOver.current = key;
    const seat = g.seats.findIndex((s) => s.playerId === me.id);
    if (seat < 0) return;
    const prize = room.prizes?.find((p) => p.seat === seat)?.amount ?? 0;
    addRecent({
      game: "ludo", at: Date.now(), won: g.winners.includes(seat), coins: prize,
      detail: `${g.settings.mode === "team" ? t("Teams") : t("{n} players", { n: g.seats.length })} · ${g.settings.rules === "family" ? t("Family") : t("Classic")}`,
    });
  }, [room, me]);

  const lastChess = useRef<string | null>(null);
  useEffect(() => {
    const r = chessRoom;
    if (!r || r.status !== "over" || !r.result || !me) return;
    const key = `${r.code}-${r.game}`;
    if (lastChess.current === key) return;
    lastChess.current = key;
    const mine = r.players[1]?.id === me.id ? "b" : "w";
    const opp = r.players[mine === "w" ? 1 : 0];
    addRecent({ game: "chess", at: Date.now(), won: r.result.winner === mine, draw: r.result.winner === null, coins: 0,
      detail: `${opp ? t("vs {name}", { name: opp.name }) : t("Chess")} · ${num(5)}+${num(5)}` });
  }, [chessRoom, me]);

  const lastSholo = useRef<string | null>(null);
  useEffect(() => {
    const r = sholoRoom;
    if (!r || r.status !== "over" || !r.result || !me) return;
    const key = `${r.code}-${r.game}`;
    if (lastSholo.current === key) return;
    lastSholo.current = key;
    const mine = r.players[1]?.id === me.id ? "b" : "a";
    const opp = r.players[mine === "a" ? 1 : 0];
    addRecent({ game: "sholo", at: Date.now(), won: r.result.winner === mine, draw: r.result.winner === null, coins: 0,
      detail: opp ? t("vs {name}", { name: opp.name }) : t("Sholo Guti") });
  }, [sholoRoom, me]);

  const lastRong = useRef<string | null>(null);
  useEffect(() => {
    const r = rongRoom;
    if (!r || r.status !== "over" || !r.winner || !me) return;
    const key = `${r.code}-${r.game}`;
    if (lastRong.current === key) return;
    lastRong.current = key;
    addRecent({ game: "rong", at: Date.now(), won: r.winner === me.id, coins: 0, detail: t("{n} players", { n: r.players.length }) });
  }, [rongRoom, me]);

  const lastSpy = useRef<string | null>(null);
  useEffect(() => {
    const r = spyRoom;
    if (!r || r.phase !== "over" || !r.winner || !me) return;
    const key = `${r.code}-${r.game}`;
    if (lastSpy.current === key) return;
    lastSpy.current = key;
    const mine = r.seats.find((p) => p?.id === me.id);
    if (!mine?.role) return; // only watched
    addRecent({ game: "spy", at: Date.now(), won: mine.role === r.winner, coins: 0,
      detail: `${mine.role === "spy" ? t("as the spy") : t("as a civilian")} · ${t("{n} players", { n: r.seats.filter(Boolean).length })}` });
  }, [spyRoom, me]);

  const openConvo = (id: string) => {
    setTab("chat"); setChatWith(id); setBellOpen(false);
    setUnread((u) => ({ ...u, [id]: 0 }));
    send({ type: "dmHistory", with: id });
  };
  const openGroup = (id: string) => {
    const key = "g:" + id;
    setTab("chat"); setChatWith(key); setBellOpen(false);
    setUnread((u) => ({ ...u, [key]: 0 }));
    send({ type: "groupHistory", group: id });
  };
  const goChat = (id: string | null) => { if (id) openConvo(id); else { setTab("chat"); setChatWith(null); setBellOpen(false); } };
  const act = (n: Notice) => {
    if (n.kind === "invite") send(n.game === "chess" ? { type: "chessJoin", code: n.roomCode } : n.game === "sholo" ? { type: "sholoJoin", code: n.roomCode } : n.game === "rong" ? { type: "rongJoin", code: n.roomCode } : n.game === "spy" ? { type: "spyJoin", code: n.roomCode } : { type: "joinRoom", code: n.roomCode });
    else if (n.kind === "message") goChat(n.from);
    else if (n.kind === "groupMessage" || n.kind === "groupAdded") openGroup(n.group);
    else goChat(null);
  };
  const unseen = notices.filter((n) => !n.seen).length;

  // live voice: join the voice of whatever game room I'm in
  const voiceKey = spyRoom ? `spy:${spyRoom.code}` : rongRoom ? `rong:${rongRoom.code}` : chessRoom ? `chess:${chessRoom.code}`
    : sholoRoom ? `sholo:${sholoRoom.code}` : room ? `ludo:${room.code}` : null;
  useEffect(() => { voice.setRoom(status === "online" ? voiceKey : null); }, [voiceKey, status]);
  // Who is Spy: only the player whose turn it is may talk while clues are given; players who are out stay quiet
  const spyMe = spyRoom && spyRoom.mySeat !== null ? spyRoom.seats[spyRoom.mySeat] : null;
  const spyPlaying = !!spyRoom && (spyRoom.phase === "clue" || spyRoom.phase === "vote" || spyRoom.phase === "reveal");
  const spyLock = !spyPlaying ? "" : !spyMe ? t("Watchers can listen, not talk") : !spyMe.alive ? t("You're out: you can listen, not talk")
    : spyRoom!.phase === "clue" && spyRoom!.turn !== spyRoom!.mySeat ? t("Wait for your turn to talk") : "";
  useEffect(() => { voice.setLocked(!!spyLock); }, [spyLock]);
  const voiceNames: Record<string, string> = {};
  for (const p of [...(spyRoom?.seats ?? []), ...(spyRoom?.audience ?? []), ...(rongRoom?.players ?? []), ...(chessRoom?.players ?? []), ...(sholoRoom?.players ?? [])]) if (p) voiceNames[p.id] = p.name;
  for (const s of room?.seats ?? []) if (s && !s.bot) voiceNames[s.playerId] = s.name;
  const voiceDock = voiceKey && me ? <VoiceDock me={me.id} names={voiceNames} lockedText={spyLock || undefined} row={!!spyRoom} /> : null;

  // where my online friends are playing (polled while the friends/chat list is open)
  useEffect(() => {
    if (tab !== "chat" || chatWith || status !== "online") return;
    send({ type: "friendsWhere" });
    const i = setInterval(() => send({ type: "friendsWhere" }), 8000);
    return () => clearInterval(i);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, chatWith, status]);
  const joinFriend = (w: FriendWhere) => {
    const n: Notice = { kind: "invite", from: "", fromName: "", roomCode: w.code, game: w.game };
    act(n);
  };

  const pwLayer = spyPw && <SpyPassword room={spyPw} onJoin={(password) => send({ type: "spyJoin", code: spyPw.code, password })} onClose={() => setSpyPw(null)} />;

  const profileLayer = profileWant && (
    <ProfileSheet who={profileWant} card={profileCard} me={me?.id ?? null} guest={!me || me.id.startsWith("guest-")} friends={friends} send={send}
      onClose={() => { closeProfile(); setProfileCard(null); }} />
  );
  const toastLayer = (
    <div className="toasts">
      {profileLayer}
      <SoundUnlock />
      {error && <div className="toast-card error-toast">{error}</div>}
      {status !== "online" && offlineLong && <div className="toast-card error-toast">{navigator.onLine ? t("Starting the game server… the first time can take up to a minute") : t("No internet on this phone. Check Wi-Fi or mobile data.")}</div>}
      {toasts.map(({ id, notice, sent, ms }) => {
        const close = () => setToasts((all) => all.filter((x) => x.id !== id));
        if (sent) return (
          <div key={id} className="toast-card fancy k-sent" style={{ "--ms": `${ms}ms` } as CSSProperties}>
            <span className="toast-av"><Avatar id={sent.id} name={sent.name} size={46} /><span className="toast-badge ok">✓</span></span>
            <span className="toast-body"><b>{t("Invite sent! 🎉")}</b><span>{t("Invited {name} to play {game}. Waiting for a reply…", { name: sent.name, game: GAME_NAME[sent.game] })}</span></span>
            <i className="toast-timer" />
          </div>
        );
        if (!notice) return null;
        const from = "from" in notice ? notice.from : null;
        const invite = notice.kind === "invite";
        return (
          <div key={id} className={`toast-card fancy k-${notice.kind}`} style={{ "--ms": `${ms}ms` } as CSSProperties}>
            <span className="toast-av">
              {from ? <Avatar id={from} name={notice.fromName} size={46} /> : <span className="toast-icon">{ICON[notice.kind]}</span>}
              <span className="toast-badge">{invite ? GAME_ART[notice.game] : ICON[notice.kind]}</span>
            </span>
            <span className="toast-body">
              {invite
                ? <><b>{notice.fromName}</b><span>{t("invites you to play {game}!", { game: GAME_NAME[notice.game] })}</span></>
                : <span className="toast-text">{noticeText(notice)}</span>}
            </span>
            <button className={`toast-go ${invite ? "glow" : ""}`} onClick={() => { act(notice); close(); }}>{invite ? t("Join") : t("View")}</button>
            <button className="toast-x" onClick={close} aria-label={t("Close")}>✕</button>
            <i className="toast-timer" />
          </div>
        );
      })}
    </div>
  );

  if (spyRoom && me) {
    return (
      <>
        {toastLayer}{pwLayer}
        {voiceDock}
        <SpyRoom room={spyRoom} me={me.id} send={send} friends={friends} emoji={chessEmoji} />
      </>
    );
  }

  if (rongRoom && me) {
    return (
      <>
        {toastLayer}{pwLayer}
        {voiceDock}
        <RongRoom room={rongRoom} me={me.id} send={send} friends={friends} emoji={chessEmoji} />
      </>
    );
  }

  if (sholoRoom && me) {
    return (
      <>
        {toastLayer}{pwLayer}
        {voiceDock}
        <SholoRoom room={sholoRoom} me={me.id} send={send} friends={friends} emoji={chessEmoji} />
      </>
    );
  }

  // a chess game takes the whole screen
  if (chessRoom && me) {
    return (
      <>
        {toastLayer}{pwLayer}
        {voiceDock}
        <ChessRoom room={chessRoom} me={me.id} send={send} friends={friends} emoji={chessEmoji} />
      </>
    );
  }

  // in a game room: the game takes the whole screen
  if (room && me) {
    return (
      <>
        {toastLayer}{pwLayer}
        {voiceDock}
        <Room room={room} me={me.id} send={send} coins={coins} friends={friends} emoji={chessEmoji} />
      </>
    );
  }

  // a chat takes the whole screen, like Messenger
  if (tab === "chat" && chatWith && me) {
    if (chatWith.startsWith("g:")) {
      const gid = chatWith.slice(2);
      const g = groups.find((x) => x.id === gid);
      const onlineCount = g ? g.members.filter((x) => x.id === me.id || friends.some((f) => f.id === x.id && f.online)).length : 0;
      return (
        <>
          {toastLayer}{pwLayer}
          <Conversation group title={g?.name ?? t("Group")} subtitle={g ? `${t("{n} members", { n: g.members.length })}${onlineCount > 1 ? ` · ${t("{n} online", { n: onlineCount - 1 })}` : ""}` : ""}
            avatar={g ? <GroupAvatar group={g} size={42} /> : null} me={me.id} messages={groupMsgs[gid] ?? []}
            onSend={(text) => send({ type: "groupSend", group: gid, text })} onVoice={(b, ms) => void sendVoice({ group: gid }, b, ms)} onPic={(f) => void sendPic({ group: gid }, f)} onBack={() => setChatWith(null)}
            onLeave={() => { send({ type: "groupLeave", group: gid }); setChatWith(null); }} />
        </>
      );
    }
    const f = friends.find((x) => x.id === chatWith);
    const fname = f?.name ?? t("Chat");
    return (
      <>
        {toastLayer}{pwLayer}
        <Conversation title={fname} subtitle={f?.online ? t("Online") : t("Offline")} online={f?.online}
          avatar={<Avatar tap id={chatWith} name={fname} size={42} online={f?.online} />} me={me.id} messages={dms[chatWith] ?? []}
          onSend={(text) => send({ type: "dmSend", to: chatWith, text })} onVoice={(b, ms) => void sendVoice({ to: chatWith }, b, ms)} onPic={(f) => void sendPic({ to: chatWith }, f)} onBack={() => setChatWith(null)} />
      </>
    );
  }

  const unreadTotal = Object.values(unread).reduce((a, b) => a + b, 0);
  const myFriendsOnline = friends.filter((f) => f.status === "friend" && f.online).length;

  return (
    <div className={`shell light ${tab === "play" && !game ? "home" : ""}`}>
      {toastLayer}{pwLayer}
      <header className="topbar-main home-top">
        <button className="me-chip" onClick={() => setTab("me")} aria-label={t("Me")}>
          <span className="me-ring"><Avatar id={me?.id} name={me?.name ?? name} size={52} /></span>
        </button>
        <span className="coin-pill">
          <i className="coin" aria-hidden />
          <b>{coins !== null ? bn(coins) : "—"}</b>
          <button className="coin-plus" onClick={() => setTab("task")} aria-label={t("Get coins")}>＋</button>
        </span>
        <span className="top-spacer" />
        <button className="top-icon" onClick={() => setTab("event")}><span className="ti ti-star">★</span><span>{t("Events")}</span></button>
        <div className="bell-wrap">
          <button className="top-icon bell" onClick={() => { setBellOpen((o) => !o); setNotices((n) => n.map((x) => ({ ...x, seen: true }))); }} aria-label={t("Notifications")}>
            <span className="ti ti-bell">🔔</span><span>{t("Alerts")}</span>{unseen > 0 && <span className="badge">{bn(unseen)}</span>}
          </button>
          {bellOpen && (
            <div className="bell-menu glass-card">
              <b>{t("Notifications")}</b>
              {notices.length === 0 ? <p className="muted small">{t("Nothing yet")}</p> : notices.map((n, i) => (
                <button key={i} className="bell-item" onClick={() => { act(n.notice); setBellOpen(false); }}>
                  <span>{ICON[n.notice.kind]}</span><span>{noticeText(n.notice)}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      </header>

      {/* reserved for ads later */}
      <div className="ad-slot" aria-hidden />

      <main className="tab-body">
        {tab === "play" && (game === "ludo"
          ? <LudoLobby send={send} publicRooms={publicRooms} coins={coins} walletOn={walletOn} onBack={() => setGame(null)} />
          : game === "chess"
          ? <ChessLobby send={send} publicChess={publicChess} onBack={() => setGame(null)} />
          : game === "spy"
          ? <SpyLobby send={send} publicSpy={publicSpy} mine={spyMine} guest={!me || me.guest} coins={coins} onBack={() => setGame(null)} />
          : game === "rong"
          ? <RongLobby send={send} publicRong={publicRong} onBack={() => setGame(null)} />
          : game === "sholo"
          ? <SholoLobby send={send} publicSholo={publicSholo} onBack={() => setGame(null)} />
          : <PlayTab onTab={(x) => setTab(x)} onOpen={(g) => setGame(g)} chessWaiting={publicChess.length} sholoWaiting={publicSholo.length} rongWaiting={publicRong.length} spyWaiting={publicSpy.length} onlineCount={online.length} friendsOnline={myFriendsOnline} publicRooms={publicRooms} />)}
        {tab === "chat" && (
          <ChatList where={friendsWhere} onJoin={joinFriend} me={me} guest={!me || me.id.startsWith("guest-")} friends={friends} results={results} groups={groups} unread={unread}
            onOpen={openConvo} onOpenGroup={openGroup} send={send} clearResults={() => setResults(null)} />
        )}
        {tab === "me" && (
          <MeTab onRename={(n) => send({ type: "nameSet", name: n })} card={myCard} onPicture={(f) => void setPicture(f)} pictureBusy={pictureBusy} me={me} name={name} playerNo={playerNo} coins={coins} guest={me ? me.guest : !loggedIn} friends={friends.filter((f) => f.status === "friend").length}
            status={status} onLogout={onLogout} />
        )}
        {tab === "event" && <EventTab />}
        {tab === "task" && <TaskTab />}
      </main>

      <nav className="bottom-nav">
        {TABS.map((tb) => (
          <button key={tb.id} className={`nav-btn ${tab === tb.id ? "on" : ""} ${tb.id === "play" ? "center" : ""}`}
            onClick={() => { setTab(tb.id); if (tb.id === "play" && tab === "play") setGame(null); }}>
            <span className="nav-icon">{tb.icon}</span>
            <span className="nav-label">{tb.label}</span>
            {tb.id === "chat" && unreadTotal > 0 && <span className="badge nav-badge">{bn(unreadTotal)}</span>}
            {tb.id === "chat" && !unreadTotal && friends.some((f) => f.status === "incoming") && <span className="dot-badge" />}
          </button>
        ))}
      </nav>
    </div>
  );
}

const ICON: Record<Notice["kind"], string> = { invite: "🎲", friendRequest: "🤝", friendAccepted: "✅", message: "💬", groupMessage: "👥", groupAdded: "👥" };

function noticeText(n: Notice): string {
  switch (n.kind) {
    case "invite": return t("{name} invited you to play {game}", { name: n.fromName, game: GAME_NAME[n.game ?? "ludo"] });
    case "friendRequest": return t("{name} wants to be friends", { name: n.fromName });
    case "friendAccepted": return t("{name} is now your friend", { name: n.fromName });
    case "message": return `${n.fromName}: ${t(n.text)}`;
    case "groupMessage": return `${n.groupName} · ${n.fromName}: ${t(n.text)}`;
    case "groupAdded": return t("{name} added you to “{group}”", { name: n.fromName, group: n.groupName });
  }
}
