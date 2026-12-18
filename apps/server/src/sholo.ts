// Sholo Guti rooms. The server owns the board and both clocks and checks every move.
import { recordResults } from "./stats.js";
import { randomInt } from "node:crypto";
import {
  SHOLO_CLOCK, SHOLO_QUIET_LIMIT, captures, sholoCount, sholoMoves, sholoStart,
  type ClientMessage, type Player, type PublicSholo, type ServerMessage, type SholoBoard, type SholoResultReason, type SholoSide, type SholoView,
} from "@game/shared";

const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const MAX_CHAT = 40;
const BASE_MS = Number(process.env.SHOLO_TEST_BASE_MS) || SHOLO_CLOCK.baseMs;

type Seat = { id: string; name: string } | null;
type Room = {
  code: string; hostId: string; visibility: "public" | "private";
  seats: [Seat, Seat]; // [a, b]
  board: SholoBoard; turn: SholoSide; chain: number | null;
  status: SholoView["status"]; lastMove: SholoView["lastMove"]; quiet: number;
  left: { a: number; b: number }; turnStart: number; timer?: NodeJS.Timeout;
  drawOffer: SholoSide | null; result: SholoView["result"]; rematch: Set<string>;
  chat: SholoView["chat"]; game: number;
};
type Deps = {
  send: (playerId: string, m: ServerMessage) => void;
  isConnected: (playerId: string) => boolean;
  /** already in a Ludo or chess room */
  busyElsewhere: (playerId: string) => boolean;
  onPublicChange: () => void;
};
type SholoMsg = Extract<ClientMessage, { type: `sholo${string}` }>;
const other = (s: SholoSide): SholoSide => (s === "a" ? "b" : "a");

export class SholoRooms {
  private rooms = new Map<string, Room>();
  private byPlayer = new Map<string, string>();
  constructor(private deps: Deps) {}

  roomCount() { return this.rooms.size; }
  codeOf(id: string) { return this.byPlayer.get(id) ?? null; }
  publicRooms(): PublicSholo[] {
    return [...this.rooms.values()]
      .filter((r) => r.visibility === "public" && r.status === "waiting" && r.seats.filter(Boolean).length === 1)
      .map((r) => ({ code: r.code, host: (r.seats[0] ?? r.seats[1])!.name }));
  }
  onConnect(p: Player) {
    const r = this.roomOf(p.id);
    if (r) this.push(r); else this.deps.send(p.id, { type: "sholo", room: null });
  }
  onDisconnect(p: Player) {
    const r = this.roomOf(p.id);
    if (!r) return;
    if (r.status !== "playing") this.leave(r, p.id); else this.push(r);
  }

  handle(p: Player, msg: SholoMsg): string | null {
    switch (msg.type) {
      case "sholoCreate": {
        if (this.roomOf(p.id)) return "You're already in a Sholo Guti room";
        if (this.deps.busyElsewhere(p.id)) return "Leave your other game room first";
        // "open to all": sit down with someone who is already waiting, if anyone is
        if (msg.visibility === "public") {
          const open = [...this.rooms.values()].find((r) => r.visibility === "public" && r.status === "waiting" && r.seats.some((s) => !s));
          if (open) return this.handle(p, { type: "sholoJoin", code: open.code });
        }
        const seats: [Seat, Seat] = [null, null];
        seats[randomInt(2)] = { id: p.id, name: p.name };
        const r = this.fresh({ code: this.newCode(), hostId: p.id, visibility: msg.visibility, seats });
        this.rooms.set(r.code, r);
        this.byPlayer.set(p.id, r.code);
        this.push(r);
        if (r.visibility === "public") this.deps.onPublicChange();
        return null;
      }
      case "sholoJoin": {
        const r = this.rooms.get(msg.code);
        if (!r) return "No Sholo Guti room with this code";
        if (this.roomOf(p.id) === r) { this.push(r); return null; }
        if (this.roomOf(p.id)) return "You're already in a Sholo Guti room";
        if (this.deps.busyElsewhere(p.id)) return "Leave your other game room first";
        const free = r.seats.findIndex((s) => !s);
        if (free < 0 || r.status !== "waiting") return "The room is full";
        r.seats[free] = { id: p.id, name: p.name };
        this.byPlayer.set(p.id, r.code);
        this.start(r);
        if (r.visibility === "public") this.deps.onPublicChange();
        return null;
      }
      case "sholoLeave": {
        const r = this.roomOf(p.id);
        if (r) this.leave(r, p.id);
        this.deps.send(p.id, { type: "sholo", room: null });
        return null;
      }
    }
    const r = this.roomOf(p.id);
    if (!r) return "You're not in a Sholo Guti room";
    const me = this.sideOf(r, p.id)!;

    switch (msg.type) {
      case "sholoMove": {
        if (r.status !== "playing") return "No game in progress";
        if (r.turn !== me) return "It's not your turn";
        if (this.tick(r)) return null;
        const mv = sholoMoves(r.board, me, r.chain).find((m) => m.from === msg.from && m.to === msg.to);
        if (!mv) return "That move isn't allowed";
        r.board[mv.to] = me;
        r.board[mv.from] = null;
        if (mv.capture !== null) r.board[mv.capture] = null;
        r.lastMove = mv;
        if (r.drawOffer) r.drawOffer = null;
        if (mv.capture !== null) {
          r.quiet = 0;
          if (sholoCount(r.board, other(me)) === 0) { this.finish(r, me, "captured"); return null; }
          // more jumps with the same piece? then the turn goes on
          if (captures(r.board, mv.to).length) { r.chain = mv.to; this.push(r); return null; }
        }
        this.endTurn(r, mv.capture === null);
        return null;
      }
      case "sholoEndTurn":
        if (r.status !== "playing" || r.turn !== me || r.chain === null) return null;
        if (this.tick(r)) return null;
        this.endTurn(r, false);
        return null;
      case "sholoResign":
        if (r.status === "playing") this.finish(r, other(me), "resign");
        return null;
      case "sholoDraw": {
        if (r.status !== "playing") return null;
        if (msg.action === "offer") {
          if (r.drawOffer === other(me)) { this.finish(r, null, "agreement"); return null; }
          r.drawOffer = me;
        } else if (r.drawOffer === other(me)) {
          if (msg.action === "accept") { this.finish(r, null, "agreement"); return null; }
          r.drawOffer = null;
        }
        this.push(r);
        return null;
      }
      case "sholoRematch": {
        if (r.status !== "over") return null;
        if (r.seats.some((s) => !s)) return "Opponent left";
        r.rematch.add(p.id);
        if (r.rematch.size === 2) {
          const game = r.game + 1, chat = r.chat;
          Object.assign(r, this.fresh({ ...r, seats: [r.seats[1], r.seats[0]] }), { game, chat });
          this.start(r);
        } else this.push(r);
        return null;
      }
      case "sholoEmoji":
        for (const s of r.seats) if (s) this.deps.send(s.id, { type: "sholoEmoji", from: p.id, emoji: msg.emoji });
        return null;
      case "sholoChat":
        r.chat = [...r.chat, { from: p.id, name: p.name, text: msg.text, at: Date.now() }].slice(-MAX_CHAT);
        this.push(r);
        return null;
    }
    return null;
  }

  // ---------- internals ----------
  private fresh(base: Pick<Room, "code" | "hostId" | "visibility" | "seats">): Room {
    return {
      ...base, board: sholoStart(), turn: "a", chain: null, status: "waiting", lastMove: null, quiet: 0,
      left: { a: BASE_MS, b: BASE_MS }, turnStart: Date.now(), drawOffer: null, result: null,
      rematch: new Set(), chat: [], game: 1,
    };
  }
  private roomOf(id: string) { const c = this.byPlayer.get(id); return c ? this.rooms.get(c) : undefined; }
  private sideOf(r: Room, id: string): SholoSide | null { return r.seats[0]?.id === id ? "a" : r.seats[1]?.id === id ? "b" : null; }

  private endTurn(r: Room, quietMove: boolean) {
    const me = r.turn;
    r.chain = null;
    r.left[me] += SHOLO_CLOCK.incrementMs;
    if (quietMove) r.quiet++;
    r.turn = other(me);
    r.turnStart = Date.now();
    if (sholoMoves(r.board, r.turn).length === 0) return this.finish(r, me, "blocked");
    if (r.quiet >= SHOLO_QUIET_LIMIT) return this.finish(r, null, "quiet");
    this.arm(r);
    this.push(r);
  }
  private start(r: Room) { r.status = "playing"; r.turnStart = Date.now(); this.arm(r); this.push(r); }
  private tick(r: Room) {
    if (r.status !== "playing") return false;
    const now = Date.now();
    r.left[r.turn] -= now - r.turnStart;
    r.turnStart = now;
    if (r.left[r.turn] > 0) return false;
    r.left[r.turn] = 0;
    this.finish(r, other(r.turn), "timeout");
    return true;
  }
  private arm(r: Room) {
    clearTimeout(r.timer);
    if (r.status !== "playing") return;
    r.timer = setTimeout(() => { if (!this.tick(r)) this.arm(r); }, Math.max(50, r.left[r.turn] - (Date.now() - r.turnStart) + 20));
  }
  private finish(r: Room, winner: SholoSide | null, reason: SholoResultReason) {
    if (r.status !== "over") recordResults("sholo", r.seats.flatMap((x, i) => (x ? [{ user: x.id, won: winner === (i === 0 ? "a" : "b") }] : [])));
    if (r.status === "playing") r.left[r.turn] = Math.max(0, r.left[r.turn] - (Date.now() - r.turnStart));
    clearTimeout(r.timer);
    r.status = "over"; r.chain = null; r.drawOffer = null;
    r.result = { winner, reason };
    r.rematch = new Set();
    this.push(r);
  }
  private leave(r: Room, id: string) {
    const me = this.sideOf(r, id);
    if (me && r.status === "playing") this.finish(r, other(me), "left");
    if (me) r.seats[me === "a" ? 0 : 1] = null;
    this.byPlayer.delete(id);
    if (r.seats.every((s) => !s)) { clearTimeout(r.timer); this.rooms.delete(r.code); }
    else {
      if (r.hostId === id) r.hostId = r.seats.find(Boolean)!.id;
      if (r.status === "over") r.rematch.clear();
      this.push(r);
    }
    if (r.visibility === "public") this.deps.onPublicChange();
  }
  private newCode() {
    let code;
    do code = Array.from({ length: 5 }, () => CODE_CHARS[randomInt(CODE_CHARS.length)]).join("");
    while (this.rooms.has(code));
    return code;
  }
  private view(r: Room, forId: string): SholoView {
    const playing = r.status === "playing";
    const legal: Record<number, number[]> = {};
    if (playing && this.sideOf(r, forId) === r.turn) for (const m of sholoMoves(r.board, r.turn, r.chain)) (legal[m.from] ??= []).push(m.to);
    return {
      code: r.code, hostId: r.hostId, visibility: r.visibility,
      players: r.seats.map((s) => (s ? { id: s.id, name: s.name, connected: this.deps.isConnected(s.id) } : null)),
      status: r.status, board: r.board.map((s) => s ?? ".").join(""), turn: r.turn, chain: r.chain,
      lastMove: r.lastMove, quiet: r.quiet,
      clock: { a: r.left.a, b: r.left.b, running: playing ? r.turn : null, elapsed: playing ? Date.now() - r.turnStart : 0 },
      legal, drawOffer: r.drawOffer, result: r.result, rematch: [...r.rematch], chat: r.chat, game: r.game,
    };
  }
  private push(r: Room) { for (const s of r.seats) if (s) this.deps.send(s.id, { type: "sholo", room: this.view(r, s.id) }); }
}
