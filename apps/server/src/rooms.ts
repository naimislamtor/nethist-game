// Ludo rooms. The server owns the game: it rolls the dice, checks every
// move against the rules engine, and runs the turn timer and the bots.
import { randomInt } from "node:crypto";
import {
  newGame, applyRoll, applyMove, autoMove, removeSeat, validSettings, payouts, ROOM_FEE, REMATCH_FEE,
  type ClientMessage, type GameState, type LudoSettings, type Player, type PublicRoom, type RoomView, type ServerMessage,
} from "@game/shared";
import { wallet, walletEnabled, WalletError } from "./wallet.js";

const TURN_MS = 30_000;
const BOT_MS = 1500;
const SINGLE_MOVE_MS = 1500;
const MAX_MISSES = 3;
const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

type SeatInfo = { playerId: string; name: string; bot: boolean } | null;
type Room = {
  code: string;
  hostId: string;
  settings: LudoSettings;
  seats: SeatInfo[];
  game: GameState | null;
  deadline: number | null;
  timer?: NodeJS.Timeout;
  botCount: number;
  visibility: "public" | "private";
  entryFee: number;
  /** Has a game been started in this room before (next start is a rematch). */
  played: boolean;
  /** Coin match in the database, while the game runs. */
  matchId: string | null;
  prizes: { seat: number; amount: number }[] | null;
  /** Waiting for the database (starting or paying out): ignore other start requests. */
  busy: boolean;
};

type Deps = {
  send: (playerId: string, m: ServerMessage) => void;
  isConnected: (playerId: string) => boolean;
  /** The list of public rooms changed. */
  onPublicChange: () => void;
};

const coinError = (e: unknown, names: Map<string, string>) => {
  if (e instanceof WalletError && e.code === "not_enough_coins") {
    const who = e.userId && names.get(e.userId);
    return who ? `${who}-এর যথেষ্ট coin নেই` : "যথেষ্ট coin নেই";
  }
  console.error("wallet error", e);
  return "Coin সার্ভারে সমস্যা হয়েছে, একটু পরে আবার চেষ্টা করুন";
};

export class Rooms {
  private rooms = new Map<string, Room>();
  private byPlayer = new Map<string, string>();
  constructor(private deps: Deps) {}

  roomCount() { return this.rooms.size; }
  codeOf(playerId: string) { return this.roomOf(playerId)?.code ?? null; }

  /** A player (re)connected: show them their room, if they are in one. */
  onConnect(p: Player) {
    const room = this.roomOf(p.id);
    if (room) this.broadcast(room);
  }

  /** A player's last connection closed. Seats are kept during a game (the timer plays for them). */
  onDisconnect(p: Player) {
    const room = this.roomOf(p.id);
    if (!room) return;
    if (!room.game || room.game.phase === "over") this.leave(p.id);
    else this.broadcast(room);
  }

  /** Public rooms that are waiting for players (shown in the lobby). */
  publicRooms(): PublicRoom[] {
    return [...this.rooms.values()]
      .filter((r) => r.visibility === "public")
      .map((r) => ({
        code: r.code,
        host: r.seats.find((s) => s?.playerId === r.hostId)?.name ?? "",
        settings: r.settings,
        entryFee: r.entryFee,
        players: r.seats.filter(Boolean).length,
        playing: Boolean(r.game && r.game.phase !== "over"),
      }));
  }

  /** Coin rules a player must meet before entering a coin room. */
  private async canPay(p: Player, fee: number): Promise<string | null> {
    if (fee <= 0) return null;
    if (!walletEnabled()) return "Coin-এর খেলা এখনো চালু হয়নি";
    if (p.guest) return "Coin-এর খেলায় লগইন করতে হবে";
    try {
      const coins = await wallet.ensure(p.id, p.name);
      if (coins < fee) return `এই খেলায় ${fee} coin লাগবে, আপনার আছে ${coins}`;
    } catch (e) { return coinError(e, new Map()); }
    return null;
  }

  async handle(p: Player, msg: ClientMessage): Promise<string | null> {
    switch (msg.type) {
      case "createRoom": {
        const priv = msg.visibility === "private";
        // a private room costs ROOM_FEE coins (only when the coin system is switched on)
        if (priv && walletEnabled() && p.guest) return "Private রুম বানাতে লগইন করতে হবে";
        const err = await this.canPay(p, msg.entryFee);
        if (err) return err;
        if (priv && walletEnabled()) {
          try { this.deps.send(p.id, { type: "coins", coins: await wallet.spend(p.id, ROOM_FEE, "private_room") }); }
          catch (e) { return e instanceof WalletError && e.code === "not_enough_coins" ? `Private রুম বানাতে ${ROOM_FEE} coin লাগবে` : coinError(e, new Map()); }
        }
        if (this.roomOf(p.id)) this.leave(p.id);
        const settings = validSettings(msg.settings as LudoSettings);
        const room: Room = {
          code: this.newCode(), hostId: p.id, settings, seats: Array(settings.seats).fill(null), game: null, deadline: null, botCount: 0,
          visibility: msg.visibility, entryFee: msg.entryFee, played: false, matchId: null, prizes: null, busy: false,
        };
        room.seats[0] = { playerId: p.id, name: p.name, bot: false };
        this.rooms.set(room.code, room);
        this.byPlayer.set(p.id, room.code);
        this.broadcast(room);
        return null;
      }
      case "joinRoom": {
        const room = this.rooms.get(msg.code);
        if (!room) return "এই কোডের কোনো রুম পাওয়া যায়নি";
        if (this.roomOf(p.id) === room) { this.broadcast(room); return null; }
        if ((room.game && room.game.phase !== "over") || room.busy) return "এই রুমে খেলা চলছে";
        const err = await this.canPay(p, room.entryFee);
        if (err) return err;
        if (this.rooms.get(room.code) !== room) return "রুমটি আর নেই";
        if (this.roomOf(p.id) === room) return null;
        room.seats = room.seats.map((s) => (s && !s.bot && this.byPlayer.get(s.playerId) !== room.code ? null : s));
        const free = room.seats.findIndex((s) => s === null);
        if (free < 0) return "রুম ভর্তি";
        if (this.roomOf(p.id)) this.leave(p.id);
        room.seats[free] = { playerId: p.id, name: p.name, bot: false };
        this.byPlayer.set(p.id, room.code);
        this.broadcast(room);
        return null;
      }
      case "leaveRoom": {
        this.leave(p.id);
        this.deps.send(p.id, { type: "room", room: null });
        return null;
      }
      case "addBot": {
        const room = this.roomOf(p.id);
        if (!room || room.hostId !== p.id) return "শুধু রুমের host bot যোগ করতে পারে";
        if (room.entryFee > 0) return "Coin-এর খেলায় bot নেওয়া যায় না, শুধু মানুষ খেলবে";
        if (room.game && room.game.phase !== "over") return "খেলা চলছে";
        const free = room.seats.findIndex((s) => s === null);
        if (free < 0) return "রুম ভর্তি";
        room.seats[free] = { playerId: `bot-${room.code}-${++room.botCount}`, name: `Bot ${room.botCount}`, bot: true };
        this.broadcast(room);
        return null;
      }
      case "startGame": {
        const room = this.roomOf(p.id);
        if (!room || room.hostId !== p.id) return "শুধু রুমের host খেলা শুরু করতে পারে";
        if ((room.game && room.game.phase !== "over") || room.busy) return "খেলা চলছে";
        // free the seats of people who left during the last game
        room.seats = room.seats.map((s) => (s && !s.bot && this.byPlayer.get(s.playerId) !== room.code ? null : s));
        if (room.seats.some((s) => s === null)) { this.broadcast(room); return "সব জায়গা পূরণ হয়নি। খেলোয়াড় বা bot যোগ করুন"; }
        const seats = room.seats as NonNullable<SeatInfo>[];
        const rematch = room.played && room.visibility === "private" && walletEnabled();
        if (room.entryFee > 0 || rematch) {
          const names = new Map(seats.map((s) => [s.playerId, s.name]));
          room.busy = true;
          let matchId: string | null = null;
          try {
            if (room.entryFee > 0) {
              if (seats.some((s) => s.bot)) throw new Error("bots in coin room");
              matchId = await wallet.startMatch(room.code, room.entryFee, seats.map((s) => s.playerId));
            }
            if (rematch) {
              try { await wallet.spend(room.hostId, REMATCH_FEE, "rematch"); }
              catch (e) {
                if (matchId) await wallet.refundMatch(matchId).catch((x) => console.error("refund failed", x));
                if (e instanceof WalletError && e.code === "not_enough_coins") throw new WalletError("not_enough_coins", room.hostId);
                throw e;
              }
            }
          } catch (e) {
            room.busy = false;
            return coinError(e, names);
          }
          room.busy = false;
          room.matchId = matchId;
          this.pushCoins(seats.map((s) => s.playerId));
          // someone may have left while we were charging
          if (seats.some((s) => this.byPlayer.get(s.playerId) !== room.code && !s.bot)) {
            if (matchId) { await wallet.refundMatch(matchId).catch((x) => console.error("refund failed", x)); room.matchId = null; this.pushCoins(seats.map((s) => s.playerId)); }
            this.broadcast(room);
            return "একজন খেলোয়াড় বের হয়ে গেছেন, খেলা শুরু হয়নি";
          }
        }
        room.played = true;
        room.prizes = null;
        room.game = newGame(room.settings, seats);
        this.step(room);
        return null;
      }
      case "roll":
      case "move": {
        const room = this.roomOf(p.id);
        const g = room?.game;
        if (!room || !g || g.phase === "over") return "কোনো খেলা চলছে না";
        const seat = g.seats[g.turn];
        if (seat.playerId !== p.id) return "এখন আপনার চাল না";
        seat.misses = 0;
        if (msg.type === "roll") {
          if (g.phase !== "roll") return null;
          applyRoll(g, randomInt(1, 7));
        } else {
          if (g.phase !== "move" || !g.moves.some((m) => m.id === msg.moveId)) return "এই চাল দেওয়া যাবে না";
          applyMove(g, msg.moveId);
        }
        this.step(room);
        return null;
      }
      default:
        return null;
    }
  }

  // ---------- internals ----------

  /** Send fresh balances to these players. */
  private pushCoins(ids: string[]) {
    if (!walletEnabled()) return;
    for (const id of ids) {
      if (id.startsWith("guest-") || id.startsWith("bot-")) continue;
      wallet.ensure(id, "").then((coins) => this.deps.send(id, { type: "coins", coins })).catch(() => {});
    }
  }

  /** A coin match ended: pay the prizes. */
  private async settle(room: Room) {
    const g = room.game, matchId = room.matchId;
    if (!g || !matchId) return;
    room.matchId = null;
    const pay = payouts(g, room.entryFee);
    room.prizes = [...pay].map(([seat, amount]) => ({ seat, amount }));
    try {
      await wallet.finishMatch(matchId, [...pay].map(([seat, amount]) => ({ user: g.seats[seat].playerId, amount })));
    } catch (e) {
      console.error("payout failed, match", matchId, e); // stays "playing" in the DB: refunded on next start
      room.prizes = null;
    }
    this.pushCoins(g.seats.map((s) => s.playerId));
    this.broadcast(room);
  }

  private roomOf(playerId: string) {
    const code = this.byPlayer.get(playerId);
    return code ? this.rooms.get(code) : undefined;
  }

  private newCode() {
    let code = "";
    do code = Array.from({ length: 4 }, () => CODE_CHARS[randomInt(CODE_CHARS.length)]).join("");
    while (this.rooms.has(code));
    return code;
  }

  private leave(playerId: string) {
    const room = this.roomOf(playerId);
    this.byPlayer.delete(playerId);
    if (!room) return;
    const idx = room.seats.findIndex((s) => s?.playerId === playerId);
    const g = room.game;
    if (g && g.phase !== "over") {
      const gi = g.seats.findIndex((s) => s.playerId === playerId);
      if (gi >= 0) removeSeat(g, gi);
    } else if (idx >= 0) {
      room.seats[idx] = null;
    }
    const humans = room.seats.filter((s) => s && !s.bot && this.byPlayer.get(s.playerId) === room.code);
    if (humans.length === 0) {
      clearTimeout(room.timer);
      if (room.matchId) { const id = room.matchId; room.matchId = null; wallet.refundMatch(id).catch((x) => console.error("refund failed", x)); }
      this.rooms.delete(room.code);
      this.deps.onPublicChange();
      return;
    }
    if (room.hostId === playerId) room.hostId = humans[0]!.playerId;
    if (g && (g.phase !== "over" || room.matchId)) this.step(room); // step() also pays out a finished coin match
    else this.broadcast(room);
  }

  /** After every change: set up the next timer (bot move, auto move, or the 30 s turn clock). */
  private step(room: Room) {
    clearTimeout(room.timer);
    room.deadline = null;
    const g = room.game;
    if (!g || g.phase === "over") {
      if (g && room.matchId) void this.settle(room);
      this.broadcast(room);
      return;
    }
    const seat = g.seats[g.turn];

    if (seat.bot) {
      room.timer = setTimeout(() => this.autoAct(room, false), BOT_MS);
    } else if (g.phase === "move" && g.moves.length === 1) {
      // only one possible move: play it for them
      room.timer = setTimeout(() => this.autoAct(room, false), SINGLE_MOVE_MS);
    } else {
      room.deadline = Date.now() + TURN_MS;
      room.timer = setTimeout(() => this.autoAct(room, true), TURN_MS);
    }
    this.broadcast(room);
  }

  private autoAct(room: Room, timedOut: boolean) {
    const g = room.game;
    if (!g || g.phase === "over") return;
    if (timedOut) {
      const seat = g.seats[g.turn];
      seat.misses++;
      if (seat.misses >= MAX_MISSES) {
        removeSeat(g, g.turn);
        return this.step(room);
      }
    }
    if (g.phase === "roll") applyRoll(g, randomInt(1, 7));
    else {
      const m = autoMove(g);
      if (m) applyMove(g, m.id);
    }
    this.step(room);
  }

  private view(room: Room): RoomView {
    return {
      code: room.code,
      hostId: room.hostId,
      settings: room.settings,
      seats: room.seats.map((s) => (s ? { ...s, connected: s.bot || this.deps.isConnected(s.playerId) } : null)),
      game: room.game,
      deadline: room.deadline,
      visibility: room.visibility,
      entryFee: room.entryFee,
      rematchFee: room.visibility === "private" && walletEnabled() ? REMATCH_FEE : 0,
      prizes: room.prizes,
    };
  }

  private broadcast(room: Room) {
    const v = this.view(room);
    for (const s of room.seats) if (s && !s.bot && this.byPlayer.get(s.playerId) === room.code) this.deps.send(s.playerId, { type: "room", room: v });
    if (room.visibility === "public") this.deps.onPublicChange();
  }
}
