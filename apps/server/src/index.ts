import { createServer } from "node:http";
import { createHash, randomUUID } from "node:crypto";
import { WebSocketServer, WebSocket } from "ws";
import { ClientMessage, PROTOCOL_VERSION, type Player, type ServerMessage, type GameKind } from "@game/shared";
import { config } from "./config.js";
import { authEnabled, saveAccountName, verifyToken } from "./auth.js";
import { Rooms } from "./rooms.js";
import { rpc, wallet, walletEnabled } from "./wallet.js";
import { cleanOldChat, Social } from "./social.js";
import { ChessRooms } from "./chess.js";
import { SholoRooms } from "./sholo.js";
import { RongRooms } from "./rong.js";
import { SpyRooms } from "./spy.js";
import { turnLast, VoiceHub } from "./voice.js";

type Conn = { ws: WebSocket; player: Player | null; joining?: boolean; picture?: string; alive: boolean; windowStart: number; count: number };
const conns = new Set<Conn>();
const byPlayer = new Map<string, Set<Conn>>();
const startedAt = Date.now();

const send = (c: Conn, m: ServerMessage) => c.ws.readyState === WebSocket.OPEN && c.ws.send(JSON.stringify(m));
const sendTo = (playerId: string, m: ServerMessage) => byPlayer.get(playerId)?.forEach((c) => send(c, m));
const online = () => {
  const seen = new Map<string, Player>();
  for (const c of conns) if (c.player) seen.set(c.player.id, c.player);
  return [...seen.values()];
};
const broadcast = (m: ServerMessage) => conns.forEach((c) => c.player && send(c, m));

let publicTimer: NodeJS.Timeout | undefined;
const rooms = new Rooms({
  send: sendTo,
  isConnected: (id) => (byPlayer.get(id)?.size ?? 0) > 0,
  // tell the lobby about public rooms (at most a few times a second)
  onPublicChange: () => { publicTimer ??= setTimeout(() => { publicTimer = undefined; broadcast({ type: "publicRooms", rooms: rooms.publicRooms() }); }, 300); },
});

let chessTimer: NodeJS.Timeout | undefined;
const chess = new ChessRooms({
  send: sendTo,
  isConnected: (id) => (byPlayer.get(id)?.size ?? 0) > 0,
  busyElsewhere: (id) => rooms.codeOf(id) !== null || sholo.codeOf(id) !== null || rong.codeOf(id) !== null || spy.codeOf(id) !== null,
  onPublicChange: () => { chessTimer ??= setTimeout(() => { chessTimer = undefined; broadcast({ type: "publicChess", rooms: chess.publicRooms() }); }, 300); },
});

let sholoTimer: NodeJS.Timeout | undefined;
const sholo: SholoRooms = new SholoRooms({
  send: sendTo,
  isConnected: (id) => (byPlayer.get(id)?.size ?? 0) > 0,
  busyElsewhere: (id) => rooms.codeOf(id) !== null || chess.codeOf(id) !== null || rong.codeOf(id) !== null || spy.codeOf(id) !== null,
  onPublicChange: () => { sholoTimer ??= setTimeout(() => { sholoTimer = undefined; broadcast({ type: "publicSholo", rooms: sholo.publicRooms() }); }, 300); },
});

let rongTimer: NodeJS.Timeout | undefined;
const rong: RongRooms = new RongRooms({
  send: sendTo,
  isConnected: (id) => (byPlayer.get(id)?.size ?? 0) > 0,
  busyElsewhere: (id) => rooms.codeOf(id) !== null || chess.codeOf(id) !== null || sholo.codeOf(id) !== null || spy.codeOf(id) !== null,
  onPublicChange: () => { rongTimer ??= setTimeout(() => { rongTimer = undefined; broadcast({ type: "publicRong", rooms: rong.publicRooms() }); }, 300); },
});

let spyTimer: NodeJS.Timeout | undefined;
const spy: SpyRooms = new SpyRooms({
  send: sendTo,
  isConnected: (id) => (byPlayer.get(id)?.size ?? 0) > 0,
  busyElsewhere: (id) => rooms.codeOf(id) !== null || chess.codeOf(id) !== null || sholo.codeOf(id) !== null || rong.codeOf(id) !== null,
  onPublicChange: () => { spyTimer ??= setTimeout(() => { spyTimer = undefined; broadcast({ type: "publicSpy", rooms: spy.publicRooms() }); }, 300); },
});

/** The game room a player is in, of any game. */
function roomCodeOf(id: string): { code: string; game: GameKind } | null {
  const c = chess.codeOf(id);
  if (c) return { code: c, game: "chess" as const };
  const s = sholo.codeOf(id);
  if (s) return { code: s, game: "sholo" as const };
  const u = rong.codeOf(id);
  if (u) return { code: u, game: "rong" as const };
  const w = spy.codeOf(id);
  if (w) return { code: w, game: "spy" as const };
  const l = rooms.codeOf(id);
  return l ? { code: l, game: "ludo" as const } : null;
}

// chat disappears after 48 hours (text, voice and pictures)
const runCleanup = () => void cleanOldChat().catch((e) => console.error("chat cleanup (did you run supabase/chat_48h.sql?)", e.message));
setTimeout(runCleanup, 30_000).unref();
setInterval(runCleanup, 3_600_000).unref();

const social = new Social({
  send: sendTo,
  isOnline: (id) => (byPlayer.get(id)?.size ?? 0) > 0,
  roomCodeOf,
  roomInfo: (w) => (w.game === "spy" ? spy.info(w.code) : null),
  onInvite: (to, w) => { if (w.game === "spy") spy.allowInvite(to, w.code); },
});
const voice = new VoiceHub({
  send: sendTo,
  roomOf: (id) => { const r = roomCodeOf(id); return r ? `${r.game}:${r.code}` : null; },
});
const VOICE = new Set(["voiceJoin", "voiceLeave", "voiceMic", "rtcSignal"]);

const SOCIAL = new Set(["picSend", "voiceSend", "avatarSet", "friendSearch", "friendRequest", "friendRespond", "dmSend", "dmHistory", "invite", "groupCreate", "groupSend", "groupHistory", "groupLeave", "friendsWhere"]);

// matches that were running when the server last stopped: give everyone their fee back
if (walletEnabled()) {
  wallet.refundUnfinished()
    .then((n) => n && console.log(`refunded ${n} unfinished coin match(es)`))
    .catch((e) => console.error("coin system not reachable (did you run supabase/coins.sql?)", e.message));
}

// ---- HTTP: health check (Render uses this) ----
const http = createServer((req, res) => {
  const origin = req.headers.origin;
  if (origin && config.allowedOrigins.includes(origin)) res.setHeader("Access-Control-Allow-Origin", origin);
  if (req.url === "/health") {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({
      ok: true, protocol: PROTOCOL_VERSION, login: authEnabled(), coins: walletEnabled(), online: online().length, rooms: rooms.roomCount(), chessRooms: chess.roomCount(), sholoRooms: sholo.roomCount(), rongRooms: rong.roomCount(), spyRooms: spy.roomCount(), voiceRooms: voice.roomCount(), turnRelays: turnLast,
      uptimeSec: Math.round((Date.now() - startedAt) / 1000),
    }));
    return;
  }
  res.writeHead(404).end();
});

// ---- WebSocket: realtime game connection on /ws ----
const wss = new WebSocketServer({
  server: http,
  path: "/ws",
  maxPayload: config.maxUploadBytes,
  verifyClient: ({ origin }: { origin?: string }) => !origin || config.allowedOrigins.includes(origin),
});

wss.on("connection", (ws) => {
  const c: Conn = { ws, player: null, alive: true, windowStart: Date.now(), count: 0 };
  conns.add(c);
  ws.on("pong", () => (c.alive = true));

  ws.on("message", async (raw) => {
    // simple flood protection
    const now = Date.now();
    if (now - c.windowStart > 1000) { c.windowStart = now; c.count = 0; }
    if (++c.count > config.maxMessagesPerSecond) return ws.close(1008, "rate limit");

    let parsed;
    try { parsed = ClientMessage.safeParse(JSON.parse(raw.toString())); } catch { parsed = null; }
    if (!parsed?.success) return send(c, { type: "error", code: "bad_message", message: "Invalid message" });
    const msg = parsed.data;
    // only voice messages and profile pictures may be big
    if (msg.type !== "voiceSend" && msg.type !== "picSend" && msg.type !== "avatarSet" && msg.type !== "rtcSignal" && (raw as Buffer).length > config.maxMessageBytes) return ws.close(1009, "too big");

    if (msg.type === "hello") {
      if (msg.protocol !== PROTOCOL_VERSION) return send(c, { type: "error", code: "old_client", message: "Please update the app" });
      if (c.player || c.joining) return;
      c.joining = true;
      if (msg.token) {
        const user = await verifyToken(msg.token);
        if (!user) { c.joining = false; return send(c, { type: "error", code: "bad_login", message: "Login expired, please log in again" }); }
        // anonymous Supabase accounts are guests: free games only, but they can keep friends
        c.player = { id: user.id, name: user.name, guest: user.anonymous };
        c.picture = user.picture;
      } else {
        // Guests: a stable id derived from a secret kept on their device (never shown to others).
        const id = msg.guestKey ? createHash("sha256").update(msg.guestKey).digest("hex").slice(0, 20) : randomUUID();
        c.player = { id: "guest-" + id, name: msg.name, guest: true };
      }
      let coins: number | null = null;
      if (!c.player.guest && walletEnabled()) coins = await wallet.ensure(c.player.id, c.player.name).catch(() => null);
      else if (msg.token && walletEnabled()) await wallet.ensureGuest(c.player.id, c.player.name).catch((e) => console.error("guest profile", e.message));
      if (c.ws.readyState !== WebSocket.OPEN) return; // left while we were checking
      if (!byPlayer.has(c.player.id)) byPlayer.set(c.player.id, new Set());
      byPlayer.get(c.player.id)!.add(c);
      send(c, { type: "welcome", you: c.player, online: online(), coins, wallet: walletEnabled() });
      send(c, { type: "publicRooms", rooms: rooms.publicRooms() });
      send(c, { type: "publicChess", rooms: chess.publicRooms() });
      send(c, { type: "publicSholo", rooms: sholo.publicRooms() });
      send(c, { type: "publicRong", rooms: rong.publicRooms() });
      send(c, { type: "publicSpy", rooms: spy.publicRooms() });
      broadcast({ type: "presence", online: online() });
      rooms.onConnect(c.player);
      chess.onConnect(c.player);
      sholo.onConnect(c.player);
      rong.onConnect(c.player);
      spy.onConnect(c.player);
      void social.onConnect(c.player, c.picture);
      return;
    }
    if (!c.player) return; // not logged in yet (the app waits for "welcome" before sending)
    if (msg.type === "ping") return send(c, { type: "pong", t: msg.t, serverTime: Date.now() });
    if (msg.type === "chat") return broadcast({ type: "chat", from: c.player, text: msg.text, at: Date.now() });
    if (VOICE.has(msg.type)) {
      const err = await voice.handle(c.player, msg as Parameters<typeof voice.handle>[1]);
      if (err) send(c, { type: "error", code: "voice", message: err });
      return;
    }
    if (msg.type.startsWith("chess")) {
      const err = chess.handle(c.player, msg as Parameters<typeof chess.handle>[1]);
      if (err) send(c, { type: "error", code: "chess", message: err });
      return;
    }
    if (msg.type.startsWith("rong")) {
      const err = rong.handle(c.player, msg as Parameters<typeof rong.handle>[1]);
      if (err) send(c, { type: "error", code: "rong", message: err });
      return;
    }
    if (msg.type.startsWith("spy")) {
      const err = await spy.handle(c.player, msg as Parameters<typeof spy.handle>[1]).catch((e) => { console.error(e); return "Something went wrong on the server"; });
      if (err) send(c, { type: "error", code: "spy", message: err });
      return;
    }
    if (msg.type.startsWith("sholo")) {
      const err = sholo.handle(c.player, msg as Parameters<typeof sholo.handle>[1]);
      if (err) send(c, { type: "error", code: "sholo", message: err });
      return;
    }
    if ((msg.type === "createRoom" || msg.type === "joinRoom") && (chess.codeOf(c.player.id) || sholo.codeOf(c.player.id) || rong.codeOf(c.player.id) || spy.codeOf(c.player.id))) {
      return send(c, { type: "error", code: "room", message: "Leave your other game room first" });
    }
    if (msg.type === "profileGet") {
      const known = [...(byPlayer.get(msg.userId) ?? [])][0]?.player?.name ?? "";
      const card = await social.card(c.player, msg.userId, known);
      return send(c, { type: "profileCard", card });
    }
    if (msg.type === "nameSet") {
      const name = msg.name.replace(/\s+/g, " ");
      const me = c.player;
      if (!me.id.startsWith("guest-")) {
        if (!(await saveAccountName(me.id, name))) return send(c, { type: "error", code: "social", message: "Couldn't change the name, try again" });
        if (walletEnabled()) await rpc("set_display_name", { p_user: me.id, p_name: name }).catch(() => null);
      }
      for (const x of byPlayer.get(me.id) ?? []) if (x.player) { x.player.name = name; send(x, { type: "you", you: x.player }); }
      return;
    }
    if (SOCIAL.has(msg.type)) {
      const err = await social.handle(c.player, msg);
      if (err) send(c, { type: "error", code: "social", message: err });
      return;
    }
    const err = await rooms.handle(c.player, msg).catch((e) => { console.error(e); return "Something went wrong on the server"; });
    if (err) send(c, { type: "error", code: "room", message: err });
  });

  ws.on("close", () => {
    conns.delete(c);
    if (!c.player) return;
    const set = byPlayer.get(c.player.id);
    set?.delete(c);
    if (set && set.size === 0) {
      byPlayer.delete(c.player.id);
      rooms.onDisconnect(c.player);
      chess.onDisconnect(c.player);
      sholo.onDisconnect(c.player);
      rong.onDisconnect(c.player);
      spy.onDisconnect(c.player);
      voice.onDisconnect(c.player);
      if (Social.hasAccount(c.player)) void social.presenceChanged(c.player.id);
    }
    broadcast({ type: "presence", online: online() });
  });
});

// drop dead connections every 30s
const heartbeat = setInterval(() => {
  for (const c of conns) {
    if (!c.alive) { c.ws.terminate(); continue; }
    c.alive = false;
    c.ws.ping();
  }
}, 30_000);

http.listen(config.port, () => console.log(`game server on http://localhost:${config.port} (ws: /ws)`));

const shutdown = () => {
  clearInterval(heartbeat);
  for (const c of conns) c.ws.close(1012, "server restart");
  http.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 5000).unref();
};
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
