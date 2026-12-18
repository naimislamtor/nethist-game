// Rongberong rooms: 2-6 players, the server owns the deck, every hand and the turn timer.
import { recordResults } from "./stats.js";
import { randomInt } from "node:crypto";
import {
  RONG_AWAY_MS, RONG_CATCH_PENALTY, RONG_W4_MS, RONG_HAND, RONG_MAX_PLAYERS, RONG_TURN_MS, rongCanPlay, rongDeck,
  type ClientMessage, type Player, type PublicRong, type RongCard, type RongColor, type RongEvent, type RongView, type ServerMessage,
} from "@game/shared";

const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const TURN_MS = Number(process.env.RONG_TEST_TURN_MS) || RONG_TURN_MS;
const W4_MS = Number(process.env.RONG_TEST_TURN_MS) || RONG_W4_MS;

type Seat = { id: string; name: string; hand: RongCard[]; called: boolean };
type Room = {
  code: string; hostId: string; visibility: "public" | "private";
  status: RongView["status"];
  seats: Seat[];
  deck: RongCard[]; discard: RongCard[]; color: RongColor | null;
  turn: number; dir: 1 | -1; drawn: number | null;
  turnEnds: number; timer?: NodeJS.Timeout;
  last: RongView["last"]; seq: number;
  winner: string | null; chat: RongView["chat"]; game: number; starter: number;
  /** Wild +4 waiting for the next player: take it or challenge. guilty = the player had the table colour. */
  w4: { by: number; victim: number; guilty: boolean } | null;
};
type Deps = {
  send: (playerId: string, m: ServerMessage) => void;
  isConnected: (playerId: string) => boolean;
  busyElsewhere: (playerId: string) => boolean;
  onPublicChange: () => void;
};
type RongMsg = Extract<ClientMessage, { type: `rong${string}` }>;

function shuffle<T>(a: T[]) {
  for (let i = a.length - 1; i > 0; i--) { const j = randomInt(i + 1); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

export class RongRooms {
  private rooms = new Map<string, Room>();
  private lastSay = new Map<string, number>();
  private byPlayer = new Map<string, string>();
  constructor(private deps: Deps) {}

  roomCount() { return this.rooms.size; }
  codeOf(id: string) { return this.byPlayer.get(id) ?? null; }
  publicRooms(): PublicRong[] {
    return [...this.rooms.values()]
      .filter((r) => r.visibility === "public" && r.status !== "playing" && r.seats.length < RONG_MAX_PLAYERS)
      .map((r) => ({ code: r.code, host: r.seats.find((s) => s.id === r.hostId)?.name ?? r.seats[0].name, players: r.seats.length }));
  }
  onConnect(p: Player) {
    const r = this.roomOf(p.id);
    if (r) { this.push(r); if (r.status === "playing") this.arm(r); } else this.deps.send(p.id, { type: "rong", room: null });
  }
  /** Leaving a waiting room happens at once; in a game the turn timer plays for them. */
  onDisconnect(p: Player) {
    const r = this.roomOf(p.id);
    if (!r) return;
    if (r.status !== "playing") this.leave(r, p.id);
    else { this.push(r); if (r.seats[r.turn]?.id === p.id) this.arm(r); }
  }

  handle(p: Player, msg: RongMsg): string | null {
    switch (msg.type) {
      case "rongCreate": {
        if (this.roomOf(p.id)) return "You're already in a Rongberong room";
        if (this.deps.busyElsewhere(p.id)) return "Leave your other game room first";
        // "open to all": join the fullest public room that is still waiting, if there is one
        if (msg.visibility === "public") {
          const open = [...this.rooms.values()]
            .filter((r) => r.visibility === "public" && r.status !== "playing" && r.seats.length < RONG_MAX_PLAYERS && r.seats.some((s) => this.deps.isConnected(s.id)))
            .sort((a, b) => b.seats.length - a.seats.length)[0];
          if (open) return this.handle(p, { type: "rongJoin", code: open.code });
        }
        const r: Room = {
          code: this.newCode(), hostId: p.id, visibility: msg.visibility, status: "waiting",
          seats: [{ id: p.id, name: p.name, hand: [], called: false }],
          deck: [], discard: [], color: null, turn: 0, dir: 1, drawn: null, turnEnds: 0,
          last: null, seq: 0, winner: null, chat: [], game: 0, starter: 0, w4: null,
        };
        this.rooms.set(r.code, r);
        this.byPlayer.set(p.id, r.code);
        this.push(r);
        if (r.visibility === "public") this.deps.onPublicChange();
        return null;
      }
      case "rongJoin": {
        const r = this.rooms.get(msg.code);
        if (!r) return "No Rongberong room with this code";
        if (this.roomOf(p.id) === r) { this.push(r); return null; }
        if (this.roomOf(p.id)) return "You're already in a Rongberong room";
        if (this.deps.busyElsewhere(p.id)) return "Leave your other game room first";
        if (r.status === "playing") return "The game has started, join the next one";
        if (r.seats.length >= RONG_MAX_PLAYERS) return "The room is full";
        r.seats.push({ id: p.id, name: p.name, hand: [], called: false });
        this.byPlayer.set(p.id, r.code);
        this.push(r);
        if (r.visibility === "public") this.deps.onPublicChange();
        return null;
      }
      case "rongLeave": {
        const r = this.roomOf(p.id);
        if (r) this.leave(r, p.id);
        this.deps.send(p.id, { type: "rong", room: null });
        return null;
      }
    }
    const r = this.roomOf(p.id);
    if (!r) return "You're not in a Rongberong room";
    const me = r.seats.findIndex((s) => s.id === p.id);
    const seat = r.seats[me];

    switch (msg.type) {
      case "rongStart": {
        if (r.hostId !== p.id) return "Only the host can start";
        if (r.status === "playing") return null;
        if (r.seats.length < 2) return "Needs at least 2 players";
        this.deal(r);
        if (r.visibility === "public") this.deps.onPublicChange();
        return null;
      }
      case "rongEmoji":
        for (const s of r.seats) this.deps.send(s.id, { type: "rongEmoji", from: p.id, emoji: msg.emoji });
        return null;
      case "rongChat": {
        // not kept anywhere: it floats across everyone's screen once
        const now = Date.now();
        if (now - (this.lastSay.get(p.id) ?? 0) < 1500) return "Wait a moment before the next message";
        this.lastSay.set(p.id, now);
        for (const s of r.seats) this.deps.send(s.id, { type: "rongSay", from: p.id, name: p.name, text: msg.text });
        return null;
      }
      case "rongCall":
        if (r.status !== "playing" || seat.hand.length > 2) return null;
        if (seat.hand.length === 2 && r.turn !== me) return null;
        if (!seat.called) { seat.called = true; this.event(r, { kind: "call", by: p.id }); this.push(r); }
        return null;
      case "rongCatch": {
        if (r.status !== "playing") return null;
        const t = r.seats.find((s) => s.id === msg.who);
        if (!t || t.id === p.id || t.hand.length !== 1 || t.called) return null;
        this.give(r, t, RONG_CATCH_PENALTY);
        this.event(r, { kind: "caught", by: p.id, who: t.id });
        this.push(r);
        return null;
      }
    }

    if (r.status !== "playing") return "No game in progress";
    if (r.turn !== me) return "It's not your turn";
    if (r.w4) {
      if (msg.type !== "rongW4") return "Take the +4 or challenge it first";
      this.resolveW4(r, msg.challenge);
      return null;
    }
    switch (msg.type) {
      case "rongPlay": {
        const i = seat.hand.findIndex((c) => c.id === msg.card);
        if (i < 0) return "That card isn't in your hand";
        const card = seat.hand[i];
        if (r.drawn !== null && card.id !== r.drawn) return "You can only play the card you drew";
        if (!rongCanPlay(card, r.discard.at(-1)!, r.color!)) return "You can't play that card now";
        if (card.c === "w" && !msg.color) return "Pick a colour";
        this.play(r, me, i, card.c === "w" ? msg.color! : card.c);
        return null;
      }
      case "rongDraw": {
        if (r.drawn !== null) return "You can only draw once";
        const [c] = this.give(r, seat, 1);
        this.event(r, { kind: "draw", by: p.id, n: 1, forced: false });
        if (c && rongCanPlay(c, r.discard.at(-1)!, r.color!)) { r.drawn = c.id; this.push(r); }
        else this.next(r, 1);
        return null;
      }
      case "rongPass":
        if (r.drawn === null) return "Draw a card first";
        this.event(r, { kind: "pass", by: p.id });
        this.next(r, 1);
        return null;
    }
    return null;
  }

  // ---------- internals ----------
  private roomOf(id: string) { const c = this.byPlayer.get(id); return c ? this.rooms.get(c) : undefined; }

  private event(r: Room, e: RongEvent) { r.last = { ...e, seq: ++r.seq } as RongView["last"]; }

  private deal(r: Room) {
    r.deck = shuffle(rongDeck());
    r.discard = [];
    for (const s of r.seats) { s.hand = r.deck.splice(0, RONG_HAND); s.called = false; }
    // the first card on the table is a number card
    const i = r.deck.findIndex((c) => /^\d$/.test(c.v));
    const first = r.deck.splice(i, 1)[0];
    r.discard.push(first);
    r.color = first.c as RongColor;
    r.status = "playing"; r.winner = null; r.dir = 1; r.drawn = null; r.game++; r.w4 = null;
    r.starter = r.starter % r.seats.length;
    r.turn = r.starter;
    r.starter++;
    this.event(r, { kind: "start" });
    this.arm(r, true);
    this.push(r);
  }

  /** Draw n cards into a hand (reshuffling the table if the deck runs out). */
  private give(r: Room, s: Seat, n: number) {
    const got: RongCard[] = [];
    for (let k = 0; k < n; k++) {
      if (!r.deck.length) {
        const top = r.discard.pop()!;
        r.deck = shuffle(r.discard);
        r.discard = [top];
      }
      const c = r.deck.pop();
      if (!c) break;
      s.hand.push(c);
      got.push(c);
    }
    if (s.hand.length > 1) s.called = false;
    return got;
  }

  private resolveW4(r: Room, challenge: boolean) {
    const w = r.w4!;
    r.w4 = null;
    const victim = r.seats[w.victim], by = r.seats[w.by];
    if (!challenge) {
      this.give(r, victim, 4);
      this.event(r, { kind: "w4take", by: victim.id });
      return this.next(r, 1);
    }
    if (w.guilty && by) {
      // caught: the player who played it draws 4, and the challenger plays as normal
      this.give(r, by, 4);
      this.event(r, { kind: "w4challenge", by: victim.id, who: by.id, won: true });
      this.arm(r, true);
      return this.push(r);
    }
    this.give(r, victim, 6);
    this.event(r, { kind: "w4challenge", by: victim.id, who: by?.id ?? "", won: false });
    return this.next(r, 1);
  }

  private play(r: Room, me: number, i: number, color: RongColor) {
    const seat = r.seats[me];
    const [card] = seat.hand.splice(i, 1);
    const before = r.color; // the colour on the table before this card (for the Wild +4 check)
    r.discard.push(card);
    r.color = color;
    this.event(r, { kind: "play", by: seat.id, card, color });
    if (seat.hand.length === 0) return this.finish(r, seat.id);
    if (seat.hand.length > 1) seat.called = false;
    const n = r.seats.length;
    switch (card.v) {
      case "skip": return this.next(r, 2);
      case "rev":
        r.dir = r.dir === 1 ? -1 : 1;
        return this.next(r, n === 2 ? 2 : 1);
      case "d2": {
        const victim = r.seats[this.at(r, 1)];
        this.give(r, victim, 2);
        return this.next(r, 2);
      }
      case "w4": {
        // the next player decides: take 4, or challenge (see RongView.w4)
        const guilty = !!before && seat.hand.some((c) => c.c === before);
        r.w4 = { by: me, victim: this.at(r, 1), guilty };
        r.turn = r.w4.victim;
        r.drawn = null;
        this.arm(r, true, W4_MS);
        return this.push(r);
      }
      default: return this.next(r, 1);
    }
  }

  private at(r: Room, steps: number) {
    const n = r.seats.length;
    return (((r.turn + r.dir * steps) % n) + n) % n;
  }

  private next(r: Room, steps: number) {
    r.turn = this.at(r, steps);
    r.drawn = null;
    this.arm(r, true);
    this.push(r);
  }

  /** Runs the turn clock (fresh = a new turn). Time out: draw one (or pass after drawing) and move on. */
  private arm(r: Room, fresh = false, ms = TURN_MS) {
    clearTimeout(r.timer);
    if (r.status !== "playing") return;
    const who = r.seats[r.turn];
    if (fresh) r.turnEnds = Date.now() + ms;
    // a player who is away gets only a few seconds
    const end = this.deps.isConnected(who.id) ? r.turnEnds : Math.min(r.turnEnds, Date.now() + RONG_AWAY_MS);
    r.timer = setTimeout(() => this.timeout(r, who.id), Math.max(0, end - Date.now()));
  }

  private timeout(r: Room, id: string) {
    if (r.status !== "playing" || r.seats[r.turn]?.id !== id) return;
    if (r.w4) return this.resolveW4(r, false); // no answer: takes the 4 cards
    const seat = r.seats[r.turn];
    if (r.drawn === null) this.give(r, seat, 1);
    this.event(r, { kind: "timeout", by: id });
    this.next(r, 1);
  }

  private finish(r: Room, winner: string) {
    clearTimeout(r.timer);
    if (r.status !== "over") recordResults("rong", r.seats.map((x) => ({ user: x.id, won: x.id === winner })));
    r.status = "over";
    r.winner = winner;
    r.drawn = null;
    this.push(r);
    if (r.visibility === "public") this.deps.onPublicChange();
  }

  private leave(r: Room, id: string) {
    const i = r.seats.findIndex((s) => s.id === id);
    this.byPlayer.delete(id);
    if (i < 0) return;
    const [s] = r.seats.splice(i, 1);
    if (!r.seats.length) { clearTimeout(r.timer); this.rooms.delete(r.code); if (r.visibility === "public") this.deps.onPublicChange(); return; }
    if (r.hostId === id) r.hostId = r.seats[0].id;
    if (r.status === "playing") {
      r.w4 = null; // seats move: a pending Wild +4 is dropped
      r.deck.unshift(...s.hand);
      this.event(r, { kind: "left", by: id, name: s.name });
      if (r.seats.length === 1) { this.finish(r, r.seats[0].id); }
      else {
        const wasTurn = i === r.turn;
        if (i < r.turn) r.turn--;
        if (r.turn >= r.seats.length) r.turn = 0;
        if (wasTurn) {
          // the next player in the current direction
          if (r.dir === -1) r.turn = (r.turn - 1 + r.seats.length) % r.seats.length;
          r.drawn = null;
          this.arm(r, true);
        }
        this.push(r);
      }
    } else this.push(r);
    if (r.visibility === "public") this.deps.onPublicChange();
  }

  private newCode() {
    let code;
    do code = Array.from({ length: 5 }, () => CODE_CHARS[randomInt(CODE_CHARS.length)]).join("");
    while (this.rooms.has(code));
    return code;
  }

  private view(r: Room, forId: string): RongView {
    const mine = r.seats.find((s) => s.id === forId);
    const myTurn = r.status === "playing" && r.seats[r.turn]?.id === forId;
    return {
      code: r.code, hostId: r.hostId, visibility: r.visibility, status: r.status,
      players: r.seats.map((s) => ({ id: s.id, name: s.name, connected: this.deps.isConnected(s.id), count: s.hand.length, called: s.called })),
      hand: mine?.hand ?? [], top: r.discard.at(-1) ?? null, color: r.color, turn: r.turn, dir: r.dir,
      deck: r.deck.length, drawn: myTurn ? r.drawn : null,
      turnLeft: r.status === "playing" ? Math.max(0, r.turnEnds - Date.now()) : 0,
      catchable: r.status === "playing" ? r.seats.filter((s) => s.hand.length === 1 && !s.called).map((s) => s.id) : [],
      last: r.last, winner: r.winner, chat: [], game: r.game,
      w4: r.w4 ? { by: r.seats[r.w4.by]?.id ?? "", victim: r.seats[r.w4.victim]?.id ?? "" } : null,
    };
  }
  private push(r: Room) { for (const s of r.seats) this.deps.send(s.id, { type: "rong", room: this.view(r, s.id) }); }
}
