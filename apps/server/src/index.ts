import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
import { WebSocketServer, WebSocket } from "ws";
import { ClientMessage, PROTOCOL_VERSION, type Player, type ServerMessage } from "@game/shared";
import { config } from "./config.js";
import { authEnabled, verifyToken } from "./auth.js";

type Conn = { ws: WebSocket; player: Player | null; joining?: boolean; alive: boolean; windowStart: number; count: number };
const conns = new Set<Conn>();
const startedAt = Date.now();

const send = (c: Conn, m: ServerMessage) => c.ws.readyState === WebSocket.OPEN && c.ws.send(JSON.stringify(m));
const online = () => [...conns].flatMap((c) => (c.player ? [c.player] : []));
const broadcast = (m: ServerMessage) => conns.forEach((c) => c.player && send(c, m));

// ---- HTTP: health check (Render uses this) ----
const http = createServer((req, res) => {
  const origin = req.headers.origin;
  if (origin && config.allowedOrigins.includes(origin)) res.setHeader("Access-Control-Allow-Origin", origin);
  if (req.url === "/health") {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ ok: true, protocol: PROTOCOL_VERSION, login: authEnabled(), online: online().length, uptimeSec: Math.round((Date.now() - startedAt) / 1000) }));
    return;
  }
  res.writeHead(404).end();
});

// ---- WebSocket: realtime game connection on /ws ----
const wss = new WebSocketServer({
  server: http,
  path: "/ws",
  maxPayload: config.maxMessageBytes,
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

    if (msg.type === "hello") {
      if (msg.protocol !== PROTOCOL_VERSION) return send(c, { type: "error", code: "old_client", message: "Please update the app" });
      if (c.player || c.joining) return;
      c.joining = true;
      if (msg.token) {
        const user = await verifyToken(msg.token);
        if (!user) { c.joining = false; return send(c, { type: "error", code: "bad_login", message: "Login expired, please log in again" }); }
        c.player = { id: user.id, name: user.name, guest: false };
      } else {
        c.player = { id: "guest-" + randomUUID(), name: msg.name, guest: true };
      }
      if (c.ws.readyState !== WebSocket.OPEN) return; // left while we were checking
      send(c, { type: "welcome", you: c.player, online: online() });
      broadcast({ type: "presence", online: online() });
      return;
    }
    if (!c.player) return send(c, { type: "error", code: "not_ready", message: "Send hello first" });
    if (msg.type === "ping") return send(c, { type: "pong", t: msg.t, serverTime: Date.now() });
    if (msg.type === "chat") return broadcast({ type: "chat", from: c.player, text: msg.text, at: Date.now() });
  });

  ws.on("close", () => {
    conns.delete(c);
    if (c.player) broadcast({ type: "presence", online: online() });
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
