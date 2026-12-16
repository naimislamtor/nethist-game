// Who is Spy rooms: 4-8 players. The server deals the secret words, runs the clue turns,
// the vote and its timers, and decides who wins. Nobody learns another player's word.
import { randomInt } from "node:crypto";
import {
  SPY_AWAY_MS, SPY_CLUE_MS, SPY_MAX_PLAYERS, SPY_MIN_PLAYERS, SPY_REVEAL_MS, SPY_VOTE_MS, SPY_WORDS, spyCount,
  type ClientMessage, type Player, type PublicSpy, type ServerMessage, type SpyPhase, type SpyView, type SpyWord,
} from "@game/shared";

const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const MAX_CHAT = 40;
const CLUE_MS = Number(process.env.SPY_TEST_MS) || SPY_CLUE_MS;
const VOTE_MS = Number(process.env.SPY_TEST_MS) || SPY_VOTE_MS;
const REVEAL_MS = Number(process.env.SPY_TEST_MS) ? 300 : SPY_REVEAL_MS;

type Seat = { id: string; name: string; alive: boolean; spy: boolean; clues: (string | null)[]; vote: string | null };
type Room = {
  code: string; hostId: string; visibility: "public" | "private";
  phase: SpyPhase; round: number; seats: Seat[];
  pair: number; spySide: 0 | 1;
  turn: number; starter: number;
  ends: number; timer?: NodeJS.Timeout;
  result: SpyView["result"]; winner: SpyView["winner"];
  chat: SpyView["chat"]; game: number;
};
type Deps = {
  send: (playerId: string, m: ServerMessage) => void;
  isConnected: (playerId: string) => boolean;
  busyElsewhere: (playerId: string) => boolean;
  onPublicChange: () => void;
};
type SpyMsg = Extract<ClientMessage, { type: `spy${string}` }>;

const norm = (s: string) => s.toLowerCase().replace(/\s+/g, "");

export class SpyRooms {
  private rooms = new Map<string, Room>();
  private byPlayer = new Map<string, string>();
  constructor(private deps: Deps) {}

  roomCount() { return this.rooms.size; }
  codeOf(id: string) { return this.byPlayer.get(id) ?? null; }
  publicRooms(): PublicSpy[] {
    return [...this.rooms.values()]
      .filter((r) => r.visibility === "public" && !this.playing(r) && r.seats.length < SPY_MAX_PLAYERS)
      .map((r) => ({ code: r.code, host: r.seats.find((s) => s.id === r.hostId)?.name ?? r.seats[0].name, players: r.seats.length }));
  }
  onConnect(p: Player) {
    const r = this.roomOf(p.id);
    if (r) { this.push(r); if (this.playing(r)) this.arm(r); } else this.deps.send(p.id, { type: "spy", room: null });
  }
  /** Leaving a waiting room happens at once; in a game the timers play for them. */
  onDisconnect(p: Player) {
    const r = this.roomOf(p.id);
    if (!r) return;
    if (!this.playing(r)) this.leave(r, p.id);
    else { this.push(r); this.arm(r); }
  }

  handle(p: Player, msg: SpyMsg): string | null {
    switch (msg.type) {
      case "spyCreate": {
        if (this.roomOf(p.id)) return "You're already in a Who is Spy room";
        if (this.deps.busyElsewhere(p.id)) return "Leave your other game room first";
        const r: Room = {
          code: this.newCode(), hostId: p.id, visibility: msg.visibility, phase: "waiting", round: 0,
          seats: [this.seat(p)], pair: 0, spySide: 0, turn: 0, starter: 0, ends: 0,
          result: null, winner: null, chat: [], game: 0,
        };
        this.rooms.set(r.code, r);
        this.byPlayer.set(p.id, r.code);
        this.push(r);
        if (r.visibility === "public") this.deps.onPublicChange();
        return null;
      }
      case "spyJoin": {
        const r = this.rooms.get(msg.code);
        if (!r) return "No Who is Spy room with this code";
        if (this.roomOf(p.id) === r) { this.push(r); return null; }
        if (this.roomOf(p.id)) return "You're already in a Who is Spy room";
        if (this.deps.busyElsewhere(p.id)) return "Leave your other game room first";
        if (this.playing(r)) return "The game has started, join the next one";
        if (r.seats.length >= SPY_MAX_PLAYERS) return "The room is full";
        r.seats.push(this.seat(p));
        this.byPlayer.set(p.id, r.code);
        this.push(r);
        if (r.visibility === "public") this.deps.onPublicChange();
        return null;
      }
      case "spyLeave": {
        const r = this.roomOf(p.id);
        if (r) this.leave(r, p.id);
        this.deps.send(p.id, { type: "spy", room: null });
        return null;
      }
    }
    const r = this.roomOf(p.id);
    if (!r) return "You're not in a Who is Spy room";
    const me = r.seats.findIndex((s) => s.id === p.id);
    const seat = r.seats[me];

    switch (msg.type) {
      case "spyStart":
        if (r.hostId !== p.id) return "Only the host can start";
        if (this.playing(r)) return null;
        if (r.seats.length < SPY_MIN_PLAYERS) return `Needs at least ${SPY_MIN_PLAYERS} players`;
        this.deal(r);
        if (r.visibility === "public") this.deps.onPublicChange();
        return null;
      case "spyEmoji":
        for (const s of r.seats) this.deps.send(s.id, { type: "spyEmoji", from: p.id, emoji: msg.emoji });
        return null;
      case "spyChat":
        r.chat = [...r.chat, { from: p.id, name: p.name, text: msg.text, at: Date.now() }].slice(-MAX_CHAT);
        this.push(r);
        return null;
      case "spyClue": {
        if (r.phase !== "clue") return "It's not time for clues";
        if (r.turn !== me) return "It's not your turn";
        const mine = SPY_WORDS[r.pair];
        const side = seat.spy ? r.spySide : (1 - r.spySide) as 0 | 1;
        const text = norm(msg.text);
        if (text.includes(norm(mine.en[side])) || text.includes(norm(mine.bn[side]))) return "Don't say your word!";
        seat.clues[r.round - 1] = msg.text;
        this.nextClue(r);
        return null;
      }
      case "spyVote": {
        if (r.phase !== "vote") return "It's not time to vote";
        if (!seat.alive) return "You're out of this game";
        if (msg.who !== "skip") {
          const t = r.seats.find((s) => s.id === msg.who);
          if (!t || !t.alive || t.id === p.id) return "You can't vote for that player";
        }
        seat.vote = msg.who;
        if (r.seats.every((s) => !s.alive || s.vote !== null)) this.count(r);
        else this.push(r);
        return null;
      }
    }
    return null;
  }

  // ---------- internals ----------
  private seat(p: Player): Seat { return { id: p.id, name: p.name, alive: true, spy: false, clues: [], vote: null }; }
  private roomOf(id: string) { const c = this.byPlayer.get(id); return c ? this.rooms.get(c) : undefined; }
  private playing(r: Room) { return r.phase === "clue" || r.phase === "vote" || r.phase === "reveal"; }

  private deal(r: Room) {
    r.pair = randomInt(SPY_WORDS.length);
    r.spySide = randomInt(2) as 0 | 1;
    const n = r.seats.length;
    const spies = new Set<number>();
    while (spies.size < spyCount(n)) spies.add(randomInt(n));
    r.seats.forEach((s, i) => { s.alive = true; s.spy = spies.has(i); s.clues = []; s.vote = null; });
    r.winner = null; r.result = null; r.round = 0; r.game++;
    r.starter = r.starter % n;
    this.startRound(r);
  }

  private startRound(r: Room) {
    r.round++;
    r.result = null;
    for (const s of r.seats) s.vote = null;
    r.phase = "clue";
    // the first speaker moves round the table each round
    r.turn = this.aliveFrom(r, (r.starter + r.round - 1) % r.seats.length);
    this.arm(r, true);
    this.push(r);
  }

  /** The first player still in the game at index i or after it. */
  private aliveFrom(r: Room, i: number) {
    for (let k = 0; k < r.seats.length; k++) {
      const j = (i + k) % r.seats.length;
      if (r.seats[j].alive) return j;
    }
    return 0;
  }

  private nextClue(r: Room) {
    // the next living player who hasn't spoken this round
    for (let k = 1; k <= r.seats.length; k++) {
      const j = (r.turn + k) % r.seats.length;
      const s = r.seats[j];
      if (s.alive && s.clues[r.round - 1] === undefined) { r.turn = j; this.arm(r, true); this.push(r); return; }
    }
    r.phase = "vote";
    this.arm(r, true);
    this.push(r);
  }

  private count(r: Room) {
    const tally: Record<string, number> = {};
    for (const s of r.seats) if (s.alive && s.vote) tally[s.vote] = (tally[s.vote] ?? 0) + 1;
    const ranked = Object.entries(tally).sort((a, b) => b[1] - a[1]);
    let out: string | null = null;
    if (ranked.length && ranked[0][0] !== "skip" && (ranked.length === 1 || ranked[1][1] < ranked[0][1])) out = ranked[0][0];
    if (out) r.seats.find((s) => s.id === out)!.alive = false;
    r.result = { out, tally };
    r.phase = "reveal";
    this.arm(r, true);
    this.push(r);
  }

  /** After the reveal: either someone has won or a new round starts. */
  private afterReveal(r: Room) {
    if (!this.checkWin(r)) this.startRound(r);
  }

  private checkWin(r: Room) {
    const spies = r.seats.filter((s) => s.alive && s.spy).length;
    const civs = r.seats.filter((s) => s.alive && !s.spy).length;
    if (spies === 0) { this.finish(r, "civ"); return true; }
    if (spies >= civs) { this.finish(r, "spy"); return true; }
    return false;
  }

  /** Runs the phase clock (fresh = a new phase or turn). */
  private arm(r: Room, fresh = false) {
    clearTimeout(r.timer);
    if (!this.playing(r)) return;
    const ms = r.phase === "clue" ? CLUE_MS : r.phase === "vote" ? VOTE_MS : REVEAL_MS;
    if (fresh) r.ends = Date.now() + ms;
    let end = r.ends;
    // a speaker who is away gets only a few seconds
    if (r.phase === "clue" && !this.deps.isConnected(r.seats[r.turn].id)) end = Math.min(end, Date.now() + SPY_AWAY_MS);
    if (r.phase === "vote" && r.seats.every((s) => !s.alive || s.vote !== null || !this.deps.isConnected(s.id))) end = Math.min(end, Date.now() + SPY_AWAY_MS);
    const phase = r.phase, round = r.round, turn = r.turn;
    r.timer = setTimeout(() => {
      if (r.phase !== phase || r.round !== round || r.turn !== turn) return;
      if (phase === "clue") { r.seats[turn].clues[round - 1] = null; this.nextClue(r); }
      else if (phase === "vote") this.count(r);
      else this.afterReveal(r);
    }, Math.max(0, end - Date.now()));
  }

  private finish(r: Room, winner: "spy" | "civ") {
    clearTimeout(r.timer);
    r.phase = "over";
    r.winner = winner;
    r.starter++;
    this.push(r);
    if (r.visibility === "public") this.deps.onPublicChange();
  }

  private leave(r: Room, id: string) {
    const i = r.seats.findIndex((s) => s.id === id);
    this.byPlayer.delete(id);
    if (i < 0) return;
    const wasTurn = r.phase === "clue" && i === r.turn;
    r.seats.splice(i, 1);
    if (!r.seats.length) { clearTimeout(r.timer); this.rooms.delete(r.code); if (r.visibility === "public") this.deps.onPublicChange(); return; }
    if (r.hostId === id) r.hostId = r.seats[0].id;
    if (this.playing(r)) {
      if (i < r.turn) r.turn--;
      if (r.turn >= r.seats.length) r.turn = 0;
      for (const s of r.seats) if (s.vote === id) s.vote = null;
      if (r.result) delete r.result.tally[id];
      if (this.checkWin(r)) { /* finished */ }
      else if (wasTurn) {
        // whoever now sits in that place speaks next, if they still have to
        r.turn = (r.turn - 1 + r.seats.length) % r.seats.length;
        this.nextClue(r);
      } else if (r.phase === "vote" && r.seats.every((s) => !s.alive || s.vote !== null)) this.count(r);
      else this.push(r);
    } else this.push(r);
    if (r.visibility === "public") this.deps.onPublicChange();
  }

  private newCode() {
    let code;
    do code = Array.from({ length: 5 }, () => CODE_CHARS[randomInt(CODE_CHARS.length)]).join("");
    while (this.rooms.has(code));
    return code;
  }

  private view(r: Room, forId: string): SpyView {
    const mine = r.seats.find((s) => s.id === forId);
    const civSide = (1 - r.spySide) as 0 | 1;
    const word: SpyWord | null = mine && (this.playing(r) || r.phase === "over") && r.game > 0
      ? { pair: r.pair, side: mine.spy ? r.spySide : civSide } : null;
    const showAll = r.phase === "over";
    return {
      code: r.code, hostId: r.hostId, visibility: r.visibility, phase: r.phase, round: r.round,
      players: r.seats.map((s) => ({
        id: s.id, name: s.name, connected: this.deps.isConnected(s.id), alive: s.alive,
        clues: Array.from({ length: s.clues.length }, (_, k) => s.clues[k] ?? null),
        voted: r.phase === "vote" && s.vote !== null,
        role: showAll || !s.alive ? (s.spy ? "spy" : "civ") : null,
      })),
      word, turn: r.turn, myVote: r.phase === "vote" ? mine?.vote ?? null : null,
      left: this.playing(r) ? Math.max(0, r.ends - Date.now()) : 0,
      result: r.phase === "reveal" ? r.result : null,
      winner: r.winner,
      words: showAll ? [{ pair: r.pair, side: civSide }, { pair: r.pair, side: r.spySide }] : null,
      chat: r.chat, game: r.game,
    };
  }
  private push(r: Room) { for (const s of r.seats) this.deps.send(s.id, { type: "spy", room: this.view(r, s.id) }); }
}
