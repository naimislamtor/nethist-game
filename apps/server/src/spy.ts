// Who is Spy rooms. Quick-match rooms are free and vanish when empty; created rooms cost
// SPY_ROOM_FEE coins, are saved for their owner, and have admins, a password and settings.
// The server deals the secret words, runs the clue turns, the vote and its timers, and decides
// who wins. Nobody learns another player's word.
import { recordResults } from "./stats.js";
import { randomBytes, randomInt, scryptSync, timingSafeEqual } from "node:crypto";
import {
  SPY_AWAY_MS, SPY_CLUE_MS, SPY_KICK_MS, SPY_MAX_PLAYERS, SPY_MAX_ROOMS, SPY_MIN_PLAYERS, SPY_REVEAL_MS, SPY_BALLOT_MS, SPY_ROOM_FEE, SPY_VOTE_MS, SPY_WORDS, spyCount,
  type ClientMessage, type MySpyRoom, type Player, type PublicSpy, type ServerMessage, type SpyLog, type SpyMode, type SpyPhase, type SpyView, type SpyWord,
} from "@game/shared";
import { rpc, walletEnabled, WalletError } from "./wallet.js";

const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const MAX_LOG = 60;
const TEST_MS = Number(process.env.SPY_TEST_MS);
const CLUE_MS = TEST_MS || SPY_CLUE_MS;
const VOTE_MS = TEST_MS || SPY_VOTE_MS;
const REVEAL_MS = TEST_MS ? 300 : SPY_REVEAL_MS;
const BALLOT_MS = TEST_MS ? 300 : SPY_BALLOT_MS;
/** Someone whose connection drops in a waiting room keeps their seat this long. */
const GRACE_MS = TEST_MS ? 1500 : 15_000;
const INVITE_MS = 30 * 60_000;

type Seat = { id: string; name: string; dealt: boolean; alive: boolean; spy: boolean; clues: (string | null)[]; vote: string | null };
type Room = {
  code: string; name: string; ownerId: string | null; admins: Set<string>;
  visibility: "public" | "private"; passHash: string | null; mode: SpyMode; size: number;
  seats: (Seat | null)[]; audience: Map<string, string>; order: string[];
  kicked: Map<string, number>; invited: Map<string, number>;
  phase: SpyPhase; round: number; pair: number; spySide: 0 | 1;
  turn: number; starter: number; ends: number; timer?: NodeJS.Timeout;
  result: SpyView["result"]; winner: SpyView["winner"]; log: SpyLog[]; game: number;
};
type Deps = {
  send: (playerId: string, m: ServerMessage) => void;
  isConnected: (playerId: string) => boolean;
  busyElsewhere: (playerId: string) => boolean;
  onPublicChange: () => void;
};
type SpyMsg = Extract<ClientMessage, { type: `spy${string}` }>;
type Row = { code: string; owner: string; name: string; visibility: "public" | "private"; password_hash: string | null; mode: SpyMode; size: number; admins: string[] };

const norm = (s: string) => s.toLowerCase().replace(/\s+/g, "");
const hashPassword = (pw: string) => { const salt = randomBytes(8).toString("hex"); return `${salt}:${scryptSync(pw, salt, 32).toString("hex")}`; };
const checkPassword = (pw: string, stored: string) => {
  const [salt, hex] = stored.split(":");
  if (!salt || !hex) return false;
  const a = scryptSync(pw, salt, 32), b = Buffer.from(hex, "hex");
  return a.length === b.length && timingSafeEqual(a, b);
};

export class SpyRooms {
  private rooms = new Map<string, Room>();
  private byPlayer = new Map<string, string>();
  private grace = new Map<string, NodeJS.Timeout>();
  /** a fake saved-room store for when there is no database (local play): rooms stay while the server runs */
  private memoryRows = new Map<string, Row>();
  constructor(private deps: Deps) {}

  roomCount() { return this.rooms.size; }
  codeOf(id: string) { return this.byPlayer.get(id) ?? null; }
  /** for "where are my friends" */
  info(code: string) { const r = this.rooms.get(code); return r ? { private: r.visibility === "private", locked: !!r.passHash } : null; }
  /** a friend was invited: let them in even if the room is private or locked */
  allowInvite(to: string, code: string) { this.rooms.get(code)?.invited.set(to, Date.now() + INVITE_MS); }

  publicRooms(): PublicSpy[] {
    return [...this.rooms.values()]
      .filter((r) => r.visibility === "public" && this.members(r).length > 0)
      .map((r) => ({
        code: r.code, name: r.name, host: this.nameOf(r, this.hostOf(r)) ?? "", players: this.seated(r).length, size: r.size,
        locked: !!r.passHash, mode: r.mode, playing: this.playing(r),
      }));
  }

  onConnect(p: Player) {
    const t = this.grace.get(p.id);
    if (t) { clearTimeout(t); this.grace.delete(p.id); }
    const r = this.roomOf(p.id);
    if (r) { this.push(r); if (this.playing(r)) this.arm(r); } else this.deps.send(p.id, { type: "spy", room: null });
  }
  /** A dropped connection keeps its place for a little while (a page reload, a tunnel). In a game the timers play for them. */
  onDisconnect(p: Player) {
    const r = this.roomOf(p.id);
    if (!r) return;
    this.push(r);
    if (this.playing(r)) { this.arm(r); return; }
    this.grace.set(p.id, setTimeout(() => {
      this.grace.delete(p.id);
      const now = this.roomOf(p.id);
      if (now && !this.deps.isConnected(p.id) && !this.playing(now)) this.leave(now, p.id);
    }, GRACE_MS));
  }

  async handle(p: Player, msg: SpyMsg): Promise<string | null> {
    switch (msg.type) {
      case "spyQuick": {
        const cur = this.roomOf(p.id);
        if (cur) { this.push(cur); return null; }
        if (this.deps.busyElsewhere(p.id)) return "Leave your other game room first";
        const open = [...this.rooms.values()]
          .filter((r) => r.visibility === "public" && !r.passHash && r.phase !== "clue" && r.phase !== "vote" && r.phase !== "reveal"
            && this.freeSeat(r) >= 0 && !this.isKicked(r, p.id))
          .sort((a, b) => this.seated(b).length - this.seated(a).length);
        const r = open[0] ?? this.make({ code: this.newCode(), name: `${p.name}'s room`, ownerId: null, visibility: "public", passHash: null, mode: "classic", size: 6, admins: [] });
        this.enter(r, p);
        return null;
      }
      case "spyCreate": {
        if (this.deps.busyElsewhere(p.id)) return "Leave your other game room first";
        if (walletEnabled() && p.guest) return "Log in to make a room";
        const passHash = msg.password ? hashPassword(msg.password) : null;
        const name = msg.name || `${p.name}'s room`;
        let code = this.newCode();
        if (walletEnabled()) {
          try {
            let coins: number | null = null;
            for (let tries = 0; coins === null; tries++) {
              try {
                coins = await rpc<number>("spy_room_create", {
                  p_owner: p.id, p_code: code, p_name: name, p_visibility: msg.visibility, p_password_hash: passHash ?? "",
                  p_mode: msg.mode, p_size: msg.size, p_fee: SPY_ROOM_FEE, p_max: SPY_MAX_ROOMS,
                });
              } catch (e) {
                // the code was taken: try another one
                if (tries < 3 && e instanceof WalletError && e.code.includes("duplicate")) { code = this.newCode(); continue; }
                throw e;
              }
            }
            this.deps.send(p.id, { type: "coins", coins });
          } catch (e) {
            const c = e instanceof WalletError ? e.code : "";
            if (c.includes("too_many_rooms")) return `You can have at most ${SPY_MAX_ROOMS} rooms. Delete one first`;
            if (c.includes("not_enough_coins")) return `Making a room costs ${SPY_ROOM_FEE} coins`;
            if (c.includes("Could not find the function")) return "Rooms aren't switched on yet";
            console.error("spy_room_create", e);
            return "Something went wrong on the server";
          }
        } else {
          if ([...this.memoryRows.values()].filter((x) => x.owner === p.id).length >= SPY_MAX_ROOMS) return `You can have at most ${SPY_MAX_ROOMS} rooms. Delete one first`;
          this.memoryRows.set(code, { code, owner: p.id, name, visibility: msg.visibility, password_hash: passHash, mode: msg.mode, size: msg.size, admins: [] });
        }
        const old = this.roomOf(p.id);
        if (old) this.leave(old, p.id);
        const r = this.make({ code, name, ownerId: p.id, visibility: msg.visibility, passHash, mode: msg.mode, size: msg.size, admins: [] });
        this.enter(r, p);
        await this.pushMine(p.id);
        return null;
      }
      case "spyJoin": {
        let r = this.rooms.get(msg.code);
        if (r && this.roomOf(p.id) === r) { this.push(r); return null; }
        if (this.deps.busyElsewhere(p.id)) return "Leave your other game room first";
        if (!r) {
          const row = await this.loadRow(msg.code);
          if (!row) return "No Who is Spy room with this code";
          r = this.rooms.get(msg.code) ?? this.make({
            code: row.code, name: row.name, ownerId: row.owner, visibility: row.visibility, passHash: row.password_hash,
            mode: row.mode, size: row.size, admins: row.admins,
          });
        }
        const boss = this.isBoss(r, p.id);
        if (!boss && this.isKicked(r, p.id)) return "You were removed from this room. Try again later";
        const invited = (r.invited.get(p.id) ?? 0) > Date.now();
        if (!boss && !invited && r.visibility === "private") { this.dropIfEmpty(r); return "This room is private. Ask someone inside to invite you"; }
        if (!boss && !invited && r.passHash) {
          if (!msg.password) { this.dropIfEmpty(r); this.deps.send(p.id, { type: "spyNeedPassword", code: r.code, name: r.name }); return null; }
          if (!checkPassword(msg.password, r.passHash)) { this.dropIfEmpty(r); return "Wrong password"; }
        }
        const old = this.roomOf(p.id);
        if (old) this.leave(old, p.id);
        this.enter(r, p);
        return null;
      }
      case "spyMine":
        await this.pushMine(p.id);
        return null;
      case "spyDelete": {
        const row = await this.loadRow(msg.code);
        if (!row || row.owner !== p.id) return "Only the owner can delete this room";
        if (walletEnabled()) await rpc<boolean>("spy_room_delete", { p_code: msg.code, p_owner: p.id });
        else this.memoryRows.delete(msg.code);
        const r = this.rooms.get(msg.code);
        if (r) {
          clearTimeout(r.timer);
          for (const id of this.members(r)) { this.byPlayer.delete(id); this.deps.send(id, { type: "spy", room: null }); }
          this.rooms.delete(r.code);
          this.deps.onPublicChange();
        }
        await this.pushMine(p.id);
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
    const me = r.seats.findIndex((s) => s?.id === p.id);
    const seat = me >= 0 ? r.seats[me]! : null;
    const between = !this.playing(r);
    const manage = this.canManage(r, p.id);
    const target = "who" in msg ? msg.who : "";
    const tName = this.nameOf(r, target) ?? "";

    switch (msg.type) {
      case "spyStart": {
        if (!manage) return "Only the host can start";
        if (!between) return null;
        if (this.seated(r).length < SPY_MIN_PLAYERS) return `Needs at least ${SPY_MIN_PLAYERS} players`;
        this.deal(r);
        this.deps.onPublicChange();
        return null;
      }
      case "spySit": {
        if (!between) return "Wait for this game to end";
        if (msg.seat >= r.size || r.seats[msg.seat]) return "That seat is taken";
        if (seat) r.seats[me] = null;
        else r.audience.delete(p.id);
        r.seats[msg.seat] = this.seat(p.id, p.name);
        this.full(r);
        this.push(r);
        this.deps.onPublicChange();
        return null;
      }
      case "spyStand": {
        if (!between) return "Wait for this game to end";
        if (!seat) return null;
        r.seats[me] = null;
        r.audience.set(p.id, p.name);
        this.push(r);
        this.deps.onPublicChange();
        return null;
      }
      case "spyLift": {
        if (!manage) return "Only the host or an admin can do that";
        if (!between) return "Wait for this game to end";
        const i = r.seats.findIndex((s) => s?.id === target);
        if (i < 0) return null;
        if (!this.outranks(r, p.id, target)) return "You can't do that to this player";
        r.seats[i] = null;
        r.audience.set(target, tName);
        this.log(r, "sys", "{name} was moved to the audience", { name: tName });
        this.push(r);
        this.deps.onPublicChange();
        return null;
      }
      case "spyKick": {
        if (!manage) return "Only the host or an admin can do that";
        if (!this.members(r).includes(target) || target === p.id) return null;
        if (!this.outranks(r, p.id, target)) return "You can't do that to this player";
        r.kicked.set(target, Date.now() + SPY_KICK_MS);
        r.invited.delete(target);
        this.log(r, "sys", "{name} was removed from the room", { name: tName });
        this.leave(r, target, true);
        this.deps.send(target, { type: "spy", room: null });
        this.deps.send(target, { type: "error", code: "spy", message: "You were removed from the room" });
        return null;
      }
      case "spyAdmin": {
        if (!r.ownerId) return "Only saved rooms have admins";
        if (r.ownerId !== p.id) return "Only the owner can choose admins";
        if (target === p.id) return null;
        if (msg.on) {
          if (!this.members(r).includes(target)) return null;
          r.admins.add(target);
          this.log(r, "sys", "{name} is now an admin", { name: tName });
        } else {
          r.admins.delete(target);
          this.log(r, "sys", "{name} is no longer an admin", { name: tName || "?" });
        }
        await this.save(r);
        this.push(r);
        return null;
      }
      case "spySettings": {
        if (!manage) return "Only the host or an admin can do that";
        if (!between && (msg.mode !== undefined || msg.size !== undefined)) return "Wait for this game to end";
        const changes: string[] = [];
        if (msg.name !== undefined && r.ownerId && msg.name !== r.name) { r.name = msg.name; changes.push("name"); }
        if (msg.visibility !== undefined && msg.visibility !== r.visibility) { r.visibility = msg.visibility; changes.push(msg.visibility); }
        if (msg.password !== undefined) {
          const had = !!r.passHash;
          r.passHash = msg.password ? hashPassword(msg.password) : null;
          if (had || msg.password) changes.push(msg.password ? "password" : "no password");
        }
        if (msg.mode !== undefined && msg.mode !== r.mode) { r.mode = msg.mode; changes.push(msg.mode); }
        if (msg.size !== undefined && msg.size !== r.size) {
          // people in seats that go away move to the audience
          for (let i = msg.size; i < r.size; i++) { const s = r.seats[i]; if (s) r.audience.set(s.id, s.name); }
          r.seats = Array.from({ length: msg.size }, (_, i) => r.seats[i] ?? null);
          r.size = msg.size;
          changes.push(`${msg.size} seats`);
        }
        if (!changes.length) return null;
        this.log(r, "sys", "{name} changed the settings: {what}", { name: p.name, what: changes.join(", ") });
        await this.save(r);
        this.push(r);
        this.deps.onPublicChange();
        return null;
      }
      case "spyEmoji":
        for (const id of this.members(r)) this.deps.send(id, { type: "spyEmoji", from: p.id, emoji: msg.emoji });
        return null;
      case "spyChat":
        r.log = [...r.log, { k: "chat" as const, text: msg.text, seat: seat ? me + 1 : null, name: p.name, from: p.id, at: Date.now() }].slice(-MAX_LOG);
        this.push(r);
        return null;
      case "spyClue": {
        if (r.phase !== "clue") return "It's not time for clues";
        if (r.turn !== me || !seat) return "It's not your turn";
        if (msg.text !== "🎙️") {
          const mine = SPY_WORDS[r.pair];
          const text = norm(msg.text);
          const sides: (0 | 1)[] = seat.spy ? (r.mode === "blank" ? [] : [r.spySide]) : [(1 - r.spySide) as 0 | 1];
          for (const side of sides) if (text.includes(norm(mine.en[side])) || text.includes(norm(mine.bn[side]))) return "Don't say your word!";
        }
        seat.clues[r.round - 1] = msg.text;
        this.nextClue(r);
        return null;
      }
      case "spyVote": {
        if (r.phase !== "vote") return "It's not time to vote";
        if (!seat || !seat.alive) return "You're out of this game";
        if (msg.who !== "skip") {
          const tgt = r.seats.find((s) => s?.id === msg.who);
          if (!tgt || !tgt.alive || tgt.id === p.id) return "You can't vote for that player";
        }
        seat.vote = msg.who;
        if (this.alive(r).every((s) => s.vote !== null)) this.count(r);
        else this.push(r);
        return null;
      }
    }
    return null;
  }

  // ---------- rooms and people ----------
  private make(o: { code: string; name: string; ownerId: string | null; visibility: "public" | "private"; passHash: string | null; mode: SpyMode; size: number; admins: string[] }): Room {
    const r: Room = {
      ...o, admins: new Set(o.admins), seats: Array(o.size).fill(null), audience: new Map(), order: [],
      kicked: new Map(), invited: new Map(), phase: "waiting", round: 0, pair: 0, spySide: 0, turn: 0, starter: 0, ends: 0,
      result: null, winner: null, log: [], game: 0,
    };
    this.rooms.set(r.code, r);
    return r;
  }

  private enter(r: Room, p: Player) {
    this.byPlayer.set(p.id, r.code);
    r.order = [...r.order.filter((x) => x !== p.id), p.id];
    const free = this.playing(r) ? -1 : this.freeSeat(r);
    if (free >= 0) r.seats[free] = this.seat(p.id, p.name);
    else r.audience.set(p.id, p.name);
    this.log(r, "sys", free >= 0 ? "{name} entered the room" : "{name} came to watch", { name: p.name });
    this.full(r);
    this.push(r);
    this.deps.onPublicChange();
  }

  private leave(r: Room, id: string, quiet = false) {
    this.byPlayer.delete(id);
    const name = this.nameOf(r, id) ?? "";
    r.order = r.order.filter((x) => x !== id);
    r.audience.delete(id);
    const i = r.seats.findIndex((s) => s?.id === id);
    if (!quiet) this.log(r, "sys", "{name} left the room", { name });
    if (i >= 0) {
      const wasTurn = r.phase === "clue" && i === r.turn;
      r.seats[i] = null;
      if (this.playing(r)) {
        for (const s of this.alive(r)) if (s.vote === id) s.vote = null;
        if (r.result) delete r.result.tally[id];
        if (!this.checkWin(r)) {
          if (wasTurn) this.nextClue(r);
          else if (r.phase === "vote" && this.alive(r).every((s) => s.vote !== null)) this.count(r);
        }
      }
    }
    if (!this.members(r).length) {
      clearTimeout(r.timer);
      this.rooms.delete(r.code);
    } else this.push(r);
    this.deps.onPublicChange();
  }

  /** A room loaded only to check a password or privacy, with nobody inside: forget it again. */
  private dropIfEmpty(r: Room) { if (!this.members(r).length) { clearTimeout(r.timer); this.rooms.delete(r.code); } }

  private full(r: Room) {
    if (!this.playing(r) && this.freeSeat(r) < 0) this.log(r, "judge", "The room is full, please get ready!");
  }

  private seat(id: string, name: string): Seat { return { id, name, dealt: false, alive: true, spy: false, clues: [], vote: null }; }
  private roomOf(id: string) { const c = this.byPlayer.get(id); return c ? this.rooms.get(c) : undefined; }
  private playing(r: Room) { return r.phase === "clue" || r.phase === "vote" || r.phase === "reveal"; }
  private seated(r: Room) { return r.seats.filter((s): s is Seat => !!s); }
  private alive(r: Room) { return this.seated(r).filter((s) => s.alive); }
  private members(r: Room) { return [...this.seated(r).map((s) => s.id), ...r.audience.keys()]; }
  private freeSeat(r: Room) { return r.seats.findIndex((s) => !s); }
  private nameOf(r: Room, id: string) { return r.seats.find((s) => s?.id === id)?.name ?? r.audience.get(id); }
  private isKicked(r: Room, id: string) { return (r.kicked.get(id) ?? 0) > Date.now(); }
  private isBoss(r: Room, id: string) { return id === r.ownerId || r.admins.has(id); }
  /** The one who runs the room right now: the owner if inside, else an admin, else whoever came first. */
  private hostOf(r: Room) {
    const inside = new Set(this.members(r));
    if (r.ownerId && inside.has(r.ownerId)) return r.ownerId;
    const admin = r.order.find((id) => r.admins.has(id) && inside.has(id));
    return admin ?? r.order.find((id) => inside.has(id)) ?? "";
  }
  private canManage(r: Room, id: string) { return this.isBoss(r, id) || this.hostOf(r) === id; }
  /** owner > admins > everyone else; a quick room's host can act on anyone */
  private outranks(r: Room, a: string, b: string) {
    if (b === r.ownerId) return false;
    if (a === r.ownerId) return true;
    if (r.admins.has(b)) return false;
    return true;
  }

  private log(r: Room, k: "sys" | "judge", text: string, vars?: SpyLog["vars"]) {
    r.log = [...r.log, { k, text, vars, at: Date.now() }].slice(-MAX_LOG);
  }

  // ---------- saved rooms ----------
  private async loadRow(code: string): Promise<Row | null> {
    if (!walletEnabled()) return this.memoryRows.get(code) ?? null;
    const rows = await rpc<Row[]>("spy_room_get", { p_code: code }).catch(() => []);
    return rows[0] ?? null;
  }
  private async save(r: Room) {
    if (!r.ownerId) return;
    const row: Row = { code: r.code, owner: r.ownerId, name: r.name, visibility: r.visibility, password_hash: r.passHash, mode: r.mode, size: r.size, admins: [...r.admins] };
    if (!walletEnabled()) { this.memoryRows.set(r.code, row); return; }
    await rpc("spy_room_save", {
      p_code: r.code, p_owner: r.ownerId, p_name: r.name, p_visibility: r.visibility, p_password_hash: r.passHash ?? "",
      p_mode: r.mode, p_size: r.size, p_admins: [...r.admins],
    }).catch((e) => console.error("spy_room_save", e.message));
  }
  private async pushMine(id: string) {
    const rows = walletEnabled()
      ? await rpc<Row[]>("spy_room_mine", { p_user: id }).catch(() => [])
      : [...this.memoryRows.values()].filter((x) => x.owner === id || x.admins.includes(id));
    const rooms: MySpyRoom[] = rows.map((x) => {
      const live = this.rooms.get(x.code);
      return {
        code: x.code, name: live?.name ?? x.name, visibility: live?.visibility ?? x.visibility, locked: live ? !!live.passHash : !!x.password_hash,
        mode: live?.mode ?? x.mode, size: live?.size ?? x.size, owner: x.owner === id, inside: live ? this.members(live).length : 0,
      };
    });
    this.deps.send(id, { type: "spyMyRooms", rooms });
  }

  // ---------- the game ----------
  private deal(r: Room) {
    r.pair = randomInt(SPY_WORDS.length);
    r.spySide = randomInt(2) as 0 | 1;
    const players = this.seated(r);
    const spies = new Set<number>();
    while (spies.size < spyCount(players.length)) spies.add(randomInt(players.length));
    players.forEach((s, i) => { s.dealt = true; s.alive = true; s.spy = spies.has(i); s.clues = []; s.vote = null; });
    r.winner = null; r.result = null; r.round = 0; r.game++;
    // the first speaker moves round the table each game
    r.starter = this.nextSeat(r, r.starter, true);
    this.log(r, "judge", "The game begins! {n} players, {s} spy(s). Everyone, check your word.", { n: players.length, s: spies.size });
    this.startRound(r);
  }

  /** The first living seated player at index i or after it (strict: after it). */
  private nextSeat(r: Room, i: number, inclusive = false) {
    for (let k = inclusive ? 0 : 1; k <= r.size; k++) {
      const j = (i + k) % r.size;
      if (r.seats[j]?.alive) return j;
    }
    return 0;
  }

  private startRound(r: Room) {
    r.round++;
    r.result = null;
    for (const s of this.seated(r)) s.vote = null;
    r.phase = "clue";
    r.turn = this.nextSeat(r, (r.starter + r.round - 1) % r.size, true);
    this.log(r, "judge", "Round {n} description starts. No.{seat} player, please start.", { n: r.round, seat: r.turn + 1 });
    this.arm(r, true);
    this.push(r);
  }

  private nextClue(r: Room) {
    for (let k = 1; k <= r.size; k++) {
      const j = (r.turn + k) % r.size;
      const s = r.seats[j];
      if (s?.alive && s.clues[r.round - 1] === undefined) { r.turn = j; this.arm(r, true); this.push(r); return; }
    }
    r.phase = "vote";
    this.log(r, "judge", "Time to vote! Tap the player you think is the spy.");
    this.arm(r, true);
    this.push(r);
  }

  private count(r: Room) {
    const tally: Record<string, number> = {};
    for (const s of this.alive(r)) if (s.vote) tally[s.vote] = (tally[s.vote] ?? 0) + 1;
    const ranked = Object.entries(tally).sort((a, b) => b[1] - a[1]);
    let out: string | null = null;
    if (ranked.length && ranked[0][0] !== "skip" && (ranked.length === 1 || ranked[1][1] < ranked[0][1])) out = ranked[0][0];
    delete tally.skip;
    // first everyone sees the ballots; who is out is told when that stage ends (see arm)
    const ballots = this.alive(r).map((s) => ({ from: s.id, to: s.vote }));
    r.result = { out, tally, ballots, stage: "ballots" };
    r.phase = "reveal";
    this.arm(r, true);
    this.push(r);
  }

  private showOut(r: Room) {
    const res = r.result!;
    const gone = res.out ? r.seats.find((s) => s?.id === res.out) : null;
    res.stage = "out";
    if (!gone) res.out = null;
    if (gone) {
      gone.alive = false;
      this.log(r, "judge", gone.spy ? "No.{seat} {name} was voted out… and was a SPY!" : "No.{seat} {name} was voted out… and was not the spy.",
        { seat: r.seats.indexOf(gone) + 1, name: gone.name });
    } else this.log(r, "judge", "Nobody was voted out this round.");
    this.arm(r, true);
    this.push(r);
  }

  private checkWin(r: Room) {
    if (!this.playing(r)) return false;
    const spies = this.alive(r).filter((s) => s.spy).length;
    const civs = this.alive(r).filter((s) => !s.spy).length;
    if (spies === 0) { this.finish(r, "civ"); return true; }
    if (spies >= civs) { this.finish(r, "spy"); return true; }
    return false;
  }

  /** Runs the phase clock (fresh = a new phase or turn). */
  private arm(r: Room, fresh = false) {
    clearTimeout(r.timer);
    if (!this.playing(r)) return;
    const ballots = r.phase === "reveal" && r.result?.stage === "ballots";
    const ms = r.phase === "clue" ? CLUE_MS : r.phase === "vote" ? VOTE_MS : ballots ? BALLOT_MS : REVEAL_MS;
    if (fresh) r.ends = Date.now() + ms;
    let end = r.ends;
    if (r.phase === "clue" && !this.deps.isConnected(r.seats[r.turn]?.id ?? "")) end = Math.min(end, Date.now() + SPY_AWAY_MS);
    if (r.phase === "vote" && this.alive(r).every((s) => s.vote !== null || !this.deps.isConnected(s.id))) end = Math.min(end, Date.now() + SPY_AWAY_MS);
    const phase = r.phase, round = r.round, turn = r.turn;
    r.timer = setTimeout(() => {
      if (r.phase !== phase || r.round !== round || r.turn !== turn || (r.phase === "reveal" && (r.result?.stage === "ballots") !== ballots)) return;
      if (phase === "clue") { const s = r.seats[turn]; if (s) s.clues[round - 1] = null; this.nextClue(r); }
      else if (phase === "vote") this.count(r);
      else if (ballots) this.showOut(r);
      else if (!this.checkWin(r)) this.startRound(r);
    }, Math.max(0, end - Date.now()));
  }

  private finish(r: Room, winner: "spy" | "civ") {
    clearTimeout(r.timer);
    if (r.phase !== "over") recordResults("spy", this.seated(r).filter((x) => x.dealt).map((x) => ({ user: x.id, won: x.spy === (winner === "spy") })));
    r.phase = "over";
    r.winner = winner;
    const spies = this.seated(r).filter((s) => s.spy).map((s) => `No.${r.seats.indexOf(s) + 1} ${s.name}`).join(", ");
    this.log(r, "judge", winner === "civ" ? "Civilians win! The spy was {who}." : "The spy wins! The spy was {who}.", { who: spies });
    // people who dropped out during the game lose their seats now
    for (const s of this.seated(r)) if (!this.deps.isConnected(s.id) && !this.grace.has(s.id)) this.onDisconnect({ id: s.id, name: s.name, guest: false });
    this.push(r);
    this.deps.onPublicChange();
  }

  private newCode() {
    let code;
    do code = Array.from({ length: 5 }, () => CODE_CHARS[randomInt(CODE_CHARS.length)]).join("");
    while (this.rooms.has(code) || this.memoryRows.has(code));
    return code;
  }

  private view(r: Room, forId: string): SpyView {
    const mySeat = r.seats.findIndex((s) => s?.id === forId);
    const mine = mySeat >= 0 ? r.seats[mySeat] : null;
    const civSide = (1 - r.spySide) as 0 | 1;
    const dealt = r.game > 0 && r.phase !== "waiting";
    const inGame = !!mine?.dealt && dealt;
    const blankSpy = r.mode === "blank" && !!mine?.spy;
    const showAll = r.phase === "over";
    return {
      code: r.code, name: r.name, ownerId: r.ownerId, admins: [...r.admins], hostId: this.hostOf(r),
      visibility: r.visibility, locked: !!r.passHash, mode: r.mode, size: r.size, phase: r.phase, round: r.round,
      seats: r.seats.map((s) => s && ({
        id: s.id, name: s.name, connected: this.deps.isConnected(s.id), alive: s.alive || !s.dealt,
        clues: s.dealt ? Array.from({ length: s.clues.length }, (_, k) => s.clues[k] ?? null) : [],
        voted: r.phase === "vote" && s.vote !== null,
        votes: r.phase === "reveal" ? r.result?.tally[s.id] ?? 0 : 0,
        role: s.dealt && (showAll || !s.alive) ? (s.spy ? "spy" : "civ") : null,
      })),
      audience: [...r.audience].map(([id, name]) => ({ id, name, connected: this.deps.isConnected(id) })),
      mySeat: mySeat >= 0 ? mySeat : null,
      word: inGame && !blankSpy ? { pair: r.pair, side: mine!.spy ? r.spySide : civSide } : null,
      cat: dealt ? SPY_WORDS[r.pair].cat : null,
      iAmSpy: inGame && blankSpy,
      turn: r.turn,
      myVote: r.phase === "vote" ? mine?.vote ?? null : null,
      left: this.playing(r) ? Math.max(0, r.ends - Date.now()) : 0,
      result: r.phase === "reveal" ? r.result : null,
      winner: r.phase === "over" ? r.winner : null,
      words: showAll && dealt ? [{ pair: r.pair, side: civSide }, r.mode === "blank" ? null : { pair: r.pair, side: r.spySide }] : null,
      log: r.log, game: r.game,
    };
  }
  private push(r: Room) { for (const id of this.members(r)) this.deps.send(id, { type: "spy", room: this.view(r, id) }); }
}
