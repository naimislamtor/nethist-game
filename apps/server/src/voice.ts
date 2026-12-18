// Live voice in game rooms. The sound itself goes straight between the players' phones
// (WebRTC); this server only says who is in the room's voice and passes the connection
// offers along, and only between players of the same game room.
import type { IceServer, Player, RtcIce, ServerMessage } from "@game/shared";

type Deps = {
  send: (playerId: string, m: ServerMessage) => void;
  /** The game room a player is in right now, like "spy:AB3CD", or null. */
  roomOf: (playerId: string) => string | null;
};

// Free public STUN servers: enough for most home Wi-Fi. A TURN relay (for strict
// mobile networks) is added only when its settings are in the environment.
const STUN: IceServer[] = [{ urls: ["stun:stun.cloudflare.com:3478", "stun:stun.l.google.com:19302"] }];

let turnCache: { ice: IceServer[]; until: number } | null = null;
/** TURN settings, provider-portable: Metered Open Relay, Cloudflare (short-lived logins made here) or any TURN server with a fixed login. */
async function turnServers(): Promise<IceServer[]> {
  const { CF_TURN_KEY_ID: keyId, CF_TURN_API_TOKEN: token, TURN_URLS: urls, TURN_USERNAME: username, TURN_CREDENTIAL: credential } = process.env;
  const pass = credential || process.env.TURN_PASSWORD;
  if (urls) return [{ urls: urls.split(",").map((u) => u.trim()), username, credential: pass }];
  // a Metered credential (username + password) with no URLs given: use Metered's relays.
  // The free plan runs on standard.relay.metered.ca; global is the docs' default, so both are offered.
  if (username && pass) {
    const hosts = (process.env.TURN_HOSTS || "standard.relay.metered.ca,global.relay.metered.ca").split(",").map((h) => h.trim()).filter(Boolean);
    return [{
      urls: hosts.flatMap((h) => [`turn:${h}:80`, `turn:${h}:80?transport=tcp`, `turn:${h}:443`, `turns:${h}:443?transport=tcp`]),
      username, credential: pass,
    }];
  }
  if (turnCache && turnCache.until > Date.now()) return turnCache.ice;
  // Metered Open Relay (free 20 GB/month, no card): app name + one credential's API key
  const { METERED_APP: app, METERED_API_KEY: apiKey } = process.env;
  if (app && apiKey) {
    try {
      const host = app.replace(/^https?:\/\//, "").replace(/\.metered\.live.*$/, "");
      const r = await fetch(`https://${encodeURIComponent(host)}.metered.live/api/v1/turn/credentials?apiKey=${encodeURIComponent(apiKey)}`);
      if (!r.ok) throw new Error(`TURN ${r.status}`);
      const list = (await r.json()) as IceServer[];
      const ice = list
        .map((s) => ({ ...s, urls: [s.urls].flat().filter((u) => u.startsWith("turn")) }))
        .filter((s) => s.urls.length);
      turnCache = { ice, until: Date.now() + 3600_000 };
      return ice;
    } catch (e) {
      console.error("TURN credentials", (e as Error).message);
      return [];
    }
  }
  if (!keyId || !token) return [];
  try {
    const r = await fetch(`https://rtc.live.cloudflare.com/v1/turn/keys/${keyId}/credentials/generate-ice-servers`, {
      method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ ttl: 86400 }),
    });
    if (!r.ok) throw new Error(`TURN ${r.status}`);
    const j = (await r.json()) as { iceServers: IceServer | IceServer[] };
    const ice = (Array.isArray(j.iceServers) ? j.iceServers : [j.iceServers])
      // keep the relay entries only (STUN is in the list already); browsers block port 53
      .map((s) => ({ ...s, urls: [s.urls].flat().filter((u) => u.startsWith("turn") && !/:53(\?|$)/.test(u)) }))
      .filter((s) => s.urls.length);
    turnCache = { ice, until: Date.now() + 12 * 3600_000 };
    return ice;
  } catch (e) {
    console.error("TURN credentials", (e as Error).message);
    return [];
  }
}

/** How many TURN relay entries the last voice room got (for the health page; no secrets). null = no voice yet. */
export let turnLast: number | null = null;

export class VoiceHub {
  private rooms = new Map<string, Map<string, boolean>>(); // room -> player -> mic on
  private where = new Map<string, string>();
  private sweep: NodeJS.Timeout;
  constructor(private deps: Deps) {
    // people who left their game room some other way leave its voice too
    this.sweep = setInterval(() => { for (const [id, key] of this.where) if (this.deps.roomOf(id) !== key) this.leave(id); }, 3000);
    this.sweep.unref();
  }
  roomCount() { return this.rooms.size; }

  async handle(p: Player, msg: { type: "voiceJoin" } | { type: "voiceLeave" } | { type: "voiceMic"; on: boolean } | { type: "rtcSignal"; to: string; sdp?: { type: "offer" | "answer"; sdp: string }; ice?: RtcIce }): Promise<string | null> {
    switch (msg.type) {
      case "voiceJoin": {
        const key = this.deps.roomOf(p.id);
        if (!key) return "Join a game room first";
        if (this.where.get(p.id) !== key) this.leave(p.id);
        if (!this.rooms.has(key)) this.rooms.set(key, new Map());
        const room = this.rooms.get(key)!;
        if (!room.has(p.id)) room.set(p.id, false);
        this.where.set(p.id, key);
        await this.push(key);
        return null;
      }
      case "voiceLeave":
        this.leave(p.id);
        this.deps.send(p.id, { type: "voicePeers", key: null, peers: [], ice: [] });
        return null;
      case "voiceMic": {
        const key = this.where.get(p.id);
        if (!key) return null;
        this.rooms.get(key)?.set(p.id, msg.on);
        await this.push(key);
        return null;
      }
      case "rtcSignal": {
        const key = this.where.get(p.id);
        // only between two players in the same room's voice, who are both still in that room
        if (!key || this.where.get(msg.to) !== key || this.deps.roomOf(p.id) !== key || msg.to === p.id) return null;
        if (!msg.sdp === !msg.ice) return null;
        this.deps.send(msg.to, { type: "rtcSignal", from: p.id, ...(msg.sdp ? { sdp: msg.sdp } : { ice: msg.ice }) });
        return null;
      }
    }
  }

  onDisconnect(p: Player) { this.leave(p.id); }

  private leave(id: string) {
    const key = this.where.get(id);
    if (!key) return;
    this.where.delete(id);
    const room = this.rooms.get(key);
    room?.delete(id);
    if (!room?.size) this.rooms.delete(key);
    else void this.push(key);
  }

  private async push(key: string) {
    const room = this.rooms.get(key);
    if (!room) return;
    const relays = await turnServers();
    turnLast = relays.length;
    const ice = [...STUN, ...relays];
    const peers = [...room].map(([id, mic]) => ({ id, mic }));
    for (const id of room.keys()) this.deps.send(id, { type: "voicePeers", key, peers, ice });
  }
}
