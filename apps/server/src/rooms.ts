// Ludo rooms. The server owns the game: it rolls the dice, checks every
// move against the rules engine, and runs the turn timer and the bots.
import { randomInt } from "node:crypto";
import {
  newGame, applyRoll, applyMove, autoMove, removeSeat, validSettings,
  type ClientMessage, type GameState, type LudoSettings, type Player, type RoomView, type ServerMessage,
} from "@game/shared";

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
};

type Deps = {
  send: (playerId: string, m: ServerMessage) => void;
  isConnected: (playerId: string) => boolean;
};

export class Rooms {
  private rooms = new Map<string, Room>();
  private byPlayer = new Map<string, string>();
  constructor(private deps: Deps) {}

  roomCount() { return this.rooms.size; }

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

  handle(p: Player, msg: ClientMessage): string | null {
    switch (msg.type) {
      case "createRoom": {
        if (this.roomOf(p.id)) this.leave(p.id);
        const settings = validSettings(msg.settings as LudoSettings);
        const room: Room = { code: this.newCode(), hostId: p.id, settings, seats: Array(settings.seats).fill(null), game: null, deadline: null, botCount: 0 };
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
        if (room.game && room.game.phase !== "over") return "এই রুমে খেলা চলছে";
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
        if (room.game && room.game.phase !== "over") return "খেলা চলছে";
        // free the seats of people who left during the last game
        room.seats = room.seats.map((s) => (s && !s.bot && this.byPlayer.get(s.playerId) !== room.code ? null : s));
        if (room.seats.some((s) => s === null)) { this.broadcast(room); return "সব জায়গা পূরণ হয়নি। খেলোয়াড় বা bot যোগ করুন"; }
        room.game = newGame(room.settings, room.seats as NonNullable<SeatInfo>[]);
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
      this.rooms.delete(room.code);
      return;
    }
    if (room.hostId === playerId) room.hostId = humans[0]!.playerId;
    if (g && g.phase !== "over") this.step(room);
    else this.broadcast(room);
  }

  /** After every change: set up the next timer (bot move, auto move, or the 30 s turn clock). */
  private step(room: Room) {
    clearTimeout(room.timer);
    room.deadline = null;
    const g = room.game;
    if (!g || g.phase === "over") { this.broadcast(room); return; }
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
    };
  }

  private broadcast(room: Room) {
    const v = this.view(room);
    for (const s of room.seats) if (s && !s.bot && this.byPlayer.get(s.playerId) === room.code) this.deps.send(s.playerId, { type: "room", room: v });
  }
}
