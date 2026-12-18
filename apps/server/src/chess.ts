// Chess rooms (international / FIDE rules, checked by chess.js on the server).
// The server owns the board and both clocks: 5 minutes each, +5 s per move.
import { recordResults } from "./stats.js";
import { randomInt } from "node:crypto";
import { Chess } from "chess.js";
import {
  CHESS_CLOCK, type ChessColor, type ChessResultReason, type ChessView, type ClientMessage, type Player, type PublicChess, type ServerMessage,
} from "@game/shared";

const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const MAX_CHAT = 40;
// only for automated tests: a shorter clock
const BASE_MS = Number(process.env.CHESS_TEST_BASE_MS) || CHESS_CLOCK.baseMs;

type Seat = { id: string; name: string } | null;
type Room = {
  code: string;
  hostId: string;
  visibility: "public" | "private";
  seats: [Seat, Seat]; // [white, black]
  chess: Chess;
  status: ChessView["status"];
  moves: string[];
  lastMove: { from: string; to: string } | null;
  left: { w: number; b: number };
  /** when the side to move started thinking */
  turnStart: number;
  timer?: NodeJS.Timeout;
  drawOffer: ChessColor | null;
  result: ChessView["result"];
  rematch: Set<string>;
  chat: ChessView["chat"];
  game: number;
};

type Deps = {
  send: (playerId: string, m: ServerMessage) => void;
  isConnected: (playerId: string) => boolean;
  /** this player is already in a Ludo room */
  busyElsewhere: (playerId: string) => boolean;
  onPublicChange: () => void;
};

type ChessMsg = Extract<ClientMessage, { type: `chess${string}` }>;

const other = (c: ChessColor): ChessColor => (c === "w" ? "b" : "w");

/** Can this side still give checkmate at all? (for "time ran out" — FIDE 6.9) */
function canMate(chess: Chess, side: ChessColor) {
  let minors = 0;
  for (const row of chess.board()) for (const sq of row) {
    if (!sq || sq.color !== side || sq.type === "k") continue;
    if (sq.type === "b" || sq.type === "n") minors++;
    else return true; // a pawn, rook or queen
  }
  return minors >= 2;
}

export class ChessRooms {
  private rooms = new Map<string, Room>();
  private byPlayer = new Map<string, string>();
  constructor(private deps: Deps) {}

  roomCount() { return this.rooms.size; }
  codeOf(playerId: string) { return this.byPlayer.get(playerId) ?? null; }

  publicRooms(): PublicChess[] {
    return [...this.rooms.values()]
      .filter((r) => r.visibility === "public" && r.status === "waiting" && r.seats.filter(Boolean).length === 1)
      .map((r) => ({ code: r.code, host: (r.seats[0] ?? r.seats[1])!.name }));
  }

  onConnect(p: Player) {
    const r = this.roomOf(p.id);
    if (r) this.push(r);
    else this.deps.send(p.id, { type: "chess", room: null });
  }

  /** Disconnects don't end a game: the clock keeps running, so they lose on time if they don't come back. */
  onDisconnect(p: Player) {
    const r = this.roomOf(p.id);
    if (!r) return;
    if (r.status !== "playing") this.leave(r, p.id);
    else this.push(r);
  }

  handle(p: Player, msg: ChessMsg): string | null {
    switch (msg.type) {
      case "chessCreate": {
        if (this.roomOf(p.id)) return "You're already in a chess room";
        if (this.deps.busyElsewhere(p.id)) return "Leave your other game room first";
        // "open to all": sit down with someone who is already waiting, if anyone is
        if (msg.visibility === "public") {
          const open = [...this.rooms.values()].find((r) => r.visibility === "public" && r.status === "waiting" && r.seats.some((s) => !s));
          if (open) return this.handle(p, { type: "chessJoin", code: open.code });
        }
        // the host plays white or black at random
        const seats: [Seat, Seat] = [null, null];
        seats[randomInt(2)] = { id: p.id, name: p.name };
        const r = this.fresh({ code: this.newCode(), hostId: p.id, visibility: msg.visibility, seats });
        this.rooms.set(r.code, r);
        this.byPlayer.set(p.id, r.code);
        this.push(r);
        if (r.visibility === "public") this.deps.onPublicChange();
        return null;
      }
      case "chessJoin": {
        const r = this.rooms.get(msg.code);
        if (!r) return "No chess room with this code";
        if (this.roomOf(p.id) === r) { this.push(r); return null; }
        if (this.roomOf(p.id)) return "You're already in a chess room";
        if (this.deps.busyElsewhere(p.id)) return "Leave your other game room first";
        const free = r.seats.findIndex((s) => !s);
        if (free < 0 || r.status !== "waiting") return "The room is full";
        r.seats[free] = { id: p.id, name: p.name };
        this.byPlayer.set(p.id, r.code);
        this.start(r);
        if (r.visibility === "public") this.deps.onPublicChange();
        return null;
      }
      case "chessLeave": {
        const r = this.roomOf(p.id);
        if (r) this.leave(r, p.id);
        this.deps.send(p.id, { type: "chess", room: null });
        return null;
      }
    }

    const r = this.roomOf(p.id);
    if (!r) return "You're not in a chess room";
    const me = this.colorOf(r, p.id)!;

    switch (msg.type) {
      case "chessMove": {
        if (r.status !== "playing") return "No game in progress";
        if (r.chess.turn() !== me) return "It's not your turn";
        if (this.tick(r)) return null; // flag fell just now
        let mv;
        try { mv = r.chess.move({ from: msg.from, to: msg.to, promotion: msg.promotion ?? "q" }); } catch { mv = null; }
        if (!mv) return "That move isn't allowed";
        r.left[me] += CHESS_CLOCK.incrementMs; // Fischer increment
        r.turnStart = Date.now();
        r.moves.push(mv.san);
        r.lastMove = { from: mv.from, to: mv.to };
        if (r.drawOffer === other(me)) r.drawOffer = null; // moving declines a pending offer
        else if (r.drawOffer === me) r.drawOffer = null;
        const c = r.chess;
        if (c.isCheckmate()) this.finish(r, me, "checkmate");
        else if (c.isStalemate()) this.finish(r, null, "stalemate");
        else if (c.isInsufficientMaterial()) this.finish(r, null, "material");
        else if (c.isThreefoldRepetition()) this.finish(r, null, "repetition");
        else if (c.isDrawByFiftyMoves()) this.finish(r, null, "fifty");
        else { this.arm(r); this.push(r); }
        return null;
      }
      case "chessResign":
        if (r.status !== "playing") return null;
        this.finish(r, other(me), "resign");
        return null;
      case "chessDraw": {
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
      case "chessRematch": {
        if (r.status !== "over") return null;
        if (r.seats.some((s) => !s)) return "Opponent left";
        r.rematch.add(p.id);
        if (r.rematch.size === 2) {
          r.seats = [r.seats[1], r.seats[0]]; // swap colours
          r.game++;
          Object.assign(r, this.fresh(r), { game: r.game, chat: r.chat });
          this.start(r);
        } else this.push(r);
        return null;
      }
      case "chessEmoji":
        for (const s of r.seats) if (s) this.deps.send(s.id, { type: "chessEmoji", from: p.id, emoji: msg.emoji });
        return null;
      case "chessChat":
        r.chat = [...r.chat, { from: p.id, name: p.name, text: msg.text, at: Date.now() }].slice(-MAX_CHAT);
        this.push(r);
        return null;
    }
    return null;
  }

  // ---------- internals ----------

  private fresh(base: Pick<Room, "code" | "hostId" | "visibility" | "seats">): Room {
    return {
      ...base, chess: new Chess(), status: "waiting", moves: [], lastMove: null,
      left: { w: BASE_MS, b: BASE_MS }, turnStart: Date.now(), drawOffer: null,
      result: null, rematch: new Set(), chat: [], game: 1,
    };
  }

  private roomOf(id: string) {
    const code = this.byPlayer.get(id);
    return code ? this.rooms.get(code) : undefined;
  }

  private colorOf(r: Room, id: string): ChessColor | null {
    return r.seats[0]?.id === id ? "w" : r.seats[1]?.id === id ? "b" : null;
  }

  private start(r: Room) {
    r.status = "playing";
    r.turnStart = Date.now();
    this.arm(r);
    this.push(r);
  }

  /** Charges the time used by the side to move; ends the game if it ran out. */
  private tick(r: Room) {
    if (r.status !== "playing") return false;
    const side = r.chess.turn();
    const now = Date.now();
    r.left[side] -= now - r.turnStart;
    r.turnStart = now;
    if (r.left[side] > 0) return false;
    r.left[side] = 0;
    // FIDE: losing on time is a draw if the opponent can't possibly checkmate
    if (canMate(r.chess, other(side))) this.finish(r, other(side), "timeout");
    else this.finish(r, null, "timeout_material");
    return true;
  }

  /** Wakes up exactly when the current player's time would run out. */
  private arm(r: Room) {
    clearTimeout(r.timer);
    if (r.status !== "playing") return;
    const side = r.chess.turn();
    r.timer = setTimeout(() => { if (!this.tick(r)) this.arm(r); }, Math.max(50, r.left[side] - (Date.now() - r.turnStart) + 20));
  }

  private finish(r: Room, winner: ChessColor | null, reason: ChessResultReason) {
    if (r.status !== "over") recordResults("chess", r.seats.flatMap((x, i) => (x ? [{ user: x.id, won: winner === (i === 0 ? "w" : "b") }] : [])));
    if (r.status === "playing") {
      const side = r.chess.turn();
      r.left[side] = Math.max(0, r.left[side] - (Date.now() - r.turnStart));
    }
    clearTimeout(r.timer);
    r.status = "over";
    r.drawOffer = null;
    r.result = { winner, reason };
    r.rematch = new Set();
    this.push(r);
  }

  private leave(r: Room, id: string) {
    const me = this.colorOf(r, id);
    if (me && r.status === "playing") this.finish(r, other(me), "left");
    if (me) r.seats[me === "w" ? 0 : 1] = null;
    this.byPlayer.delete(id);
    if (r.seats.every((s) => !s)) {
      clearTimeout(r.timer);
      this.rooms.delete(r.code);
    } else {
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

  private view(r: Room, forId: string): ChessView {
    const playing = r.status === "playing";
    const turn = r.chess.turn();
    const legal: Record<string, string[]> = {};
    if (playing && this.colorOf(r, forId) === turn) {
      for (const m of r.chess.moves({ verbose: true })) (legal[m.from] ??= []).includes(m.to) || legal[m.from].push(m.to);
    }
    return {
      code: r.code, hostId: r.hostId, visibility: r.visibility,
      players: r.seats.map((s) => (s ? { id: s.id, name: s.name, connected: this.deps.isConnected(s.id) } : null)),
      status: r.status, fen: r.chess.fen(), moves: r.moves, lastMove: r.lastMove, turn,
      inCheck: r.chess.inCheck(),
      clock: { w: r.left.w, b: r.left.b, running: playing ? turn : null, elapsed: playing ? Date.now() - r.turnStart : 0 },
      legal, drawOffer: r.drawOffer, result: r.result, rematch: [...r.rematch], chat: r.chat, game: r.game,
    };
  }

  private push(r: Room) {
    for (const s of r.seats) if (s) this.deps.send(s.id, { type: "chess", room: this.view(r, s.id) });
  }
}
