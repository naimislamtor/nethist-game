// Messages shared by the web/Android client and the game server.
// The server validates every incoming message with these schemas:
// never trust the client for coins, scores or match results.
import { z } from "zod";
import type { GameState, LudoSettings } from "./ludo";

export * from "./ludo";
export * from "./chess";
export * from "./sholo";
export * from "./rong";
export * from "./spy";
import { CHESS_EMOJIS, type ChessView, type PublicChess } from "./chess";
import type { PublicSholo, SholoView } from "./sholo";
import { RONG_COLORS, type PublicRong, type RongView } from "./rong";
import { SPY_CLUE_MAX, SPY_MAX_PLAYERS, SPY_MIN_PLAYERS, SPY_NAME_MAX, SPY_PASSWORD_MAX, type MySpyRoom, type PublicSpy, type SpyView } from "./spy";

export const PROTOCOL_VERSION = 1;
const Uuid = z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);

// ---- client -> server ----
/** Longest voice message, and the most bytes one may take. */
export const VOICE_MAX_MS = 30_000;
export const VOICE_MAX_BYTES = 600 * 1024;
/** A profile picture after the app shrinks it. */
export const AVATAR_MAX_BYTES = 200 * 1024;
/** A picture sent in chat (the app shrinks it first). */
export const CHAT_PIC_MAX_BYTES = 250 * 1024;
/** Chat messages (text, voice, pictures) are deleted after this many hours. */
export const CHAT_KEEP_HOURS = 48;
/** Where a player's profile picture lives (public Supabase Storage). */
export const avatarUrl = (supabaseUrl: string, userId: string) => `${supabaseUrl.replace(/\/$/, "")}/storage/v1/object/public/avatars/${userId}.img`;

/** Longest WebRTC session description we pass along (audio only, with its network candidates). */
export const RTC_SDP_MAX = 12000;
/** Someone in the room's live voice; mic = their microphone is on. */
export type VoicePeer = { id: string; mic: boolean };
export type IceServer = { urls: string | string[]; username?: string; credential?: string };

export const ClientMessage = z.discriminatedUnion("type", [
  // token: Supabase login token. Without it the player joins as a guest.
  z.object({
    type: z.literal("hello"),
    protocol: z.number().int(),
    name: z.string().trim().min(1).max(24),
    token: z.string().max(4096).optional(),
    // Random secret kept on the device so a guest gets the same id after reconnecting.
    guestKey: z.string().min(16).max(64).optional(),
  }),
  z.object({ type: z.literal("ping"), t: z.number() }),
  z.object({ type: z.literal("chat"), text: z.string().trim().min(1).max(200) }),
  // ---- Ludo rooms ----
  z.object({
    type: z.literal("createRoom"),
    settings: z.object({
      mode: z.enum(["single", "team"]),
      rules: z.enum(["standard", "family"]),
      pieces: z.union([z.literal(4), z.literal(6)]),
      seats: z.union([z.literal(2), z.literal(3), z.literal(4), z.literal(6)]),
    }),
    // public: shown in the lobby, anyone can join. private: join by code only, costs ROOM_FEE coins.
    visibility: z.enum(["public", "private"]).default("private"),
    entryFee: z.union([z.literal(0), z.literal(10), z.literal(20), z.literal(50), z.literal(100)]).default(0),
  }),
  z.object({ type: z.literal("joinRoom"), code: z.string().trim().toUpperCase().length(4) }),
  z.object({ type: z.literal("leaveRoom") }),
  z.object({ type: z.literal("addBot") }),
  z.object({ type: z.literal("startGame") }),
  // flick: the die was thrown by hand (it runs over the board) instead of tapped (it spins in place)
  z.object({ type: z.literal("roll"), flick: z.boolean().optional() }),
  z.object({ type: z.literal("move"), moveId: z.number().int().min(0).max(100) }),
  z.object({ type: z.literal("ludoEmoji"), emoji: z.enum(CHESS_EMOJIS) }),
  // two-player rooms: choose my own colour before the game starts
  z.object({ type: z.literal("pickColor"), color: z.number().int().min(0).max(3) }),
  // ---- friends & chat (logged-in players only) ----
  z.object({ type: z.literal("friendSearch"), q: z.string().trim().min(1).max(40) }),
  z.object({ type: z.literal("friendRequest"), userId: Uuid }),
  z.object({ type: z.literal("friendRespond"), userId: Uuid, accept: z.boolean() }),
  z.object({ type: z.literal("dmSend"), to: Uuid, text: z.string().trim().min(1).max(500) }),
  z.object({ type: z.literal("dmHistory"), with: Uuid }),
  // ---- profiles ----
  z.object({ type: z.literal("profileGet"), userId: z.string().min(1).max(64) }),
  z.object({ type: z.literal("nameSet"), name: z.string().trim().min(2).max(24) }),
  // invite a friend into the room I am in
  z.object({ type: z.literal("invite"), to: Uuid }),
  // ---- group chats (members must be my friends) ----
  z.object({ type: z.literal("groupCreate"), name: z.string().trim().min(1).max(40), members: z.array(Uuid).min(1).max(49) }),
  z.object({ type: z.literal("groupSend"), group: Uuid, text: z.string().trim().min(1).max(500) }),
  z.object({ type: z.literal("groupHistory"), group: Uuid }),
  z.object({ type: z.literal("groupLeave"), group: Uuid }),
  // ---- a picture / screenshot in chat (shrunk by the app), as base64 ----
  z.object({
    type: z.literal("picSend"), to: Uuid.optional(), group: Uuid.optional(),
    mime: z.enum(["image/webp", "image/jpeg"]),
    data: z.string().min(100).max(Math.ceil((CHAT_PIC_MAX_BYTES * 4) / 3) + 8),
  }),
  // ---- short voice message (to a friend or a group), audio as base64 ----
  z.object({
    type: z.literal("voiceSend"), to: Uuid.optional(), group: Uuid.optional(),
    mime: z.enum(["audio/webm", "audio/ogg", "audio/mp4", "audio/mpeg", "audio/aac"]),
    ms: z.number().int().min(300).max(VOICE_MAX_MS + 1500),
    data: z.string().min(100).max(Math.ceil((VOICE_MAX_BYTES * 4) / 3) + 8),
  }),
  // ---- chess ----
  z.object({ type: z.literal("chessCreate"), visibility: z.enum(["public", "private"]).default("private") }),
  z.object({ type: z.literal("chessJoin"), code: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{4,6}$/) }),
  z.object({ type: z.literal("chessLeave") }),
  z.object({ type: z.literal("chessMove"), from: z.string().regex(/^[a-h][1-8]$/), to: z.string().regex(/^[a-h][1-8]$/), promotion: z.enum(["q", "r", "b", "n"]).optional() }),
  z.object({ type: z.literal("chessResign") }),
  z.object({ type: z.literal("chessDraw"), action: z.enum(["offer", "accept", "decline"]) }),
  z.object({ type: z.literal("chessRematch") }),
  z.object({ type: z.literal("chessEmoji"), emoji: z.enum(CHESS_EMOJIS) }),
  z.object({ type: z.literal("chessChat"), text: z.string().trim().min(1).max(200) }),
  // ---- sholo guti ----
  z.object({ type: z.literal("sholoCreate"), visibility: z.enum(["public", "private"]).default("private") }),
  z.object({ type: z.literal("sholoJoin"), code: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{4,6}$/) }),
  z.object({ type: z.literal("sholoLeave") }),
  z.object({ type: z.literal("sholoMove"), from: z.number().int().min(0).max(36), to: z.number().int().min(0).max(36) }),
  z.object({ type: z.literal("sholoEndTurn") }),
  z.object({ type: z.literal("sholoResign") }),
  z.object({ type: z.literal("sholoDraw"), action: z.enum(["offer", "accept", "decline"]) }),
  z.object({ type: z.literal("sholoRematch") }),
  z.object({ type: z.literal("sholoEmoji"), emoji: z.enum(CHESS_EMOJIS) }),
  z.object({ type: z.literal("sholoChat"), text: z.string().trim().min(1).max(200) }),
  // ---- রঙবেরঙ ----
  z.object({ type: z.literal("rongCreate"), visibility: z.enum(["public", "private"]).default("private") }),
  z.object({ type: z.literal("rongJoin"), code: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{4,6}$/) }),
  z.object({ type: z.literal("rongLeave") }),
  z.object({ type: z.literal("rongStart") }),
  z.object({ type: z.literal("rongPlay"), card: z.number().int().min(0).max(200), color: z.enum(RONG_COLORS).optional() }),
  z.object({ type: z.literal("rongDraw") }),
  z.object({ type: z.literal("rongPass") }),
  z.object({ type: z.literal("rongCall") }),
  z.object({ type: z.literal("rongCatch"), who: z.string().min(1).max(80) }),
  z.object({ type: z.literal("rongEmoji"), emoji: z.enum(CHESS_EMOJIS) }),
  z.object({ type: z.literal("rongChat"), text: z.string().trim().min(1).max(200) }),
  z.object({ type: z.literal("rongW4"), challenge: z.boolean() }),
  // ---- Who is Spy ----
  // Who is Spy. Quick match: any open public room (or a new free one). Create: a saved room, costs SPY_ROOM_FEE coins.
  z.object({ type: z.literal("spyQuick") }),
  // where my online friends are playing right now
  z.object({ type: z.literal("friendsWhere") }),
  z.object({
    type: z.literal("spyCreate"), name: z.string().trim().max(SPY_NAME_MAX).default(""),
    visibility: z.enum(["public", "private"]), password: z.string().trim().max(SPY_PASSWORD_MAX).default(""),
    mode: z.enum(["classic", "blank"]).default("classic"), size: z.number().int().min(SPY_MIN_PLAYERS).max(SPY_MAX_PLAYERS).default(6),
  }),
  z.object({ type: z.literal("spyJoin"), code: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{4,6}$/), password: z.string().max(SPY_PASSWORD_MAX).optional() }),
  z.object({ type: z.literal("spyMine") }),
  z.object({ type: z.literal("spyDelete"), code: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{4,6}$/) }),
  z.object({ type: z.literal("spyLeave") }),
  z.object({ type: z.literal("spyStart") }),
  z.object({ type: z.literal("spySit"), seat: z.number().int().min(0).max(SPY_MAX_PLAYERS - 1) }),
  z.object({ type: z.literal("spyStand") }),
  z.object({ type: z.literal("spyKick"), who: z.string().min(1).max(80) }),
  z.object({ type: z.literal("spyLift"), who: z.string().min(1).max(80) }),
  z.object({ type: z.literal("spyAdmin"), who: z.string().min(1).max(80), on: z.boolean() }),
  z.object({
    type: z.literal("spySettings"), name: z.string().trim().min(1).max(SPY_NAME_MAX).optional(),
    visibility: z.enum(["public", "private"]).optional(), password: z.string().trim().max(SPY_PASSWORD_MAX).optional(),
    mode: z.enum(["classic", "blank"]).optional(), size: z.number().int().min(SPY_MIN_PLAYERS).max(SPY_MAX_PLAYERS).optional(),
  }),
  z.object({ type: z.literal("spyClue"), text: z.string().trim().min(1).max(SPY_CLUE_MAX) }),
  z.object({ type: z.literal("spyVote"), who: z.string().min(1).max(80) }),
  z.object({ type: z.literal("spyEmoji"), emoji: z.enum(CHESS_EMOJIS) }),
  z.object({ type: z.literal("spyChat"), text: z.string().trim().min(1).max(200) }),
  // ---- live voice inside the game room you are in (WebRTC; the server only passes the offers along) ----
  z.object({ type: z.literal("voiceJoin") }),
  z.object({ type: z.literal("voiceLeave") }),
  z.object({ type: z.literal("voiceMic"), on: z.boolean() }),
  z.object({
    type: z.literal("rtcSignal"), to: z.string().min(1).max(80),
    sdp: z.object({ type: z.enum(["offer", "answer"]), sdp: z.string().min(1).max(RTC_SDP_MAX) }).optional(),
    // a network address found after the offer/answer went out (so a slow phone network still connects)
    ice: z.object({ candidate: z.string().max(1000), sdpMid: z.string().max(40).nullable().optional(), sdpMLineIndex: z.number().int().min(0).max(20).nullable().optional() }).optional(),
  }),
  // ---- my profile picture (already shrunk by the app), base64 ----
  z.object({ type: z.literal("avatarSet"), mime: z.enum(["image/webp", "image/jpeg"]), data: z.string().min(100).max(Math.ceil((AVATAR_MAX_BYTES * 4) / 3) + 8) }),
]);
export type ClientMessage = z.infer<typeof ClientMessage>;

// ---- server -> client ----
export type Player = { id: string; name: string; guest: boolean };

/** Wins and games of one game, for a profile card. */
export type GameStat = { game: "ludo" | "chess" | "sholo" | "rong" | "spy"; played: number; wins: number };
/** What a player sees after tapping someone. friend: null = not friends, no request either way. */
export type PlayerCard = {
  id: string; name: string; playerNo: number | null;
  friend: "friend" | "outgoing" | "incoming" | null;
  stats: GameStat[];
  /** a local guest or a bot: no saved profile */
  noAccount?: boolean;
};

export type ServerMessage =
  | { type: "profileCard"; card: PlayerCard }
  | { type: "you"; you: Player }
  | { type: "welcome"; you: Player; online: Player[]; coins: number | null; wallet: boolean }
  | { type: "coins"; coins: number }
  | { type: "publicRooms"; rooms: PublicRoom[] }
  | { type: "pong"; t: number; serverTime: number }
  | { type: "presence"; online: Player[] }
  | { type: "chat"; from: Player; text: string; at: number }
  | { type: "room"; room: RoomView | null }
  | { type: "error"; code: string; message: string }
  | { type: "profile"; playerNo: number | null }
  | { type: "friends"; friends: Friend[] }
  | { type: "searchResults"; players: { id: string; name: string; playerNo: number }[] }
  | { type: "dm"; message: DirectMessage }
  | { type: "dmHistory"; with: string; messages: DirectMessage[] }
  | { type: "notify"; notice: Notice }
  | { type: "groups"; groups: Group[] }
  | { type: "groupMessage"; group: string; message: GroupMessage }
  | { type: "groupHistory"; group: string; messages: GroupMessage[] }
  | { type: "avatarSaved"; at: number }
  | { type: "chess"; room: ChessView | null }
  | { type: "chessEmoji"; from: string; emoji: string }
  | { type: "ludoEmoji"; from: string; emoji: string }
  | { type: "publicChess"; rooms: PublicChess[] }
  | { type: "sholo"; room: SholoView | null }
  | { type: "inviteSent"; to: string; game: GameKind }
  | { type: "rong"; room: RongView | null }
  | { type: "rongEmoji"; from: string; emoji: string }
  | { type: "rongSay"; from: string; name: string; text: string }
  | { type: "publicRong"; rooms: PublicRong[] }
  | { type: "spy"; room: SpyView | null }
  | { type: "spyEmoji"; from: string; emoji: string }
  | { type: "spyMyRooms"; rooms: MySpyRoom[] }
  | { type: "friendsWhere"; where: Record<string, FriendWhere> }
  /** this room has a password: ask for it and join again */
  | { type: "spyNeedPassword"; code: string; name: string }
  | { type: "publicSpy"; rooms: PublicSpy[] }
  | { type: "voicePeers"; key: string | null; peers: VoicePeer[]; ice: IceServer[] }
  | { type: "rtcSignal"; from: string; sdp?: { type: "offer" | "answer"; sdp: string }; ice?: RtcIce }
  | { type: "sholoEmoji"; from: string; emoji: string }
  | { type: "publicSholo"; rooms: PublicSholo[] };

export type GameKind = "ludo" | "chess" | "sholo" | "rong" | "spy";
export type Friend = {
  id: string; name: string; playerNo: number;
  status: "friend" | "incoming" | "outgoing";
  online: boolean;
  last: { text: string; fromMe: boolean; at: number } | null;
};
/** The game room a friend is in: a private room can't be joined without an invite, a locked one asks for its password. */
export type FriendWhere = { game: GameKind; code: string; private: boolean; locked: boolean };
/** Friends + requests sent, and the most a guest / a registered player may have. */
export const FRIEND_LIMIT = { guest: 15, user: 50 } as const;
/** Messages you can send in a row before the other person must reply. */
export const MAX_UNANSWERED = 3;
export type Group = {
  id: string; name: string; owner: string | null;
  members: { id: string; name: string }[];
  last: { text: string; fromName: string; fromMe: boolean; at: number } | null;
};
export type Voice = { url: string; ms: number };
export type RtcIce = { candidate: string; sdpMid?: string | null; sdpMLineIndex?: number | null };
export type ChatPic = { url: string };
export type GroupMessage = { id: number; from: string | null; fromName: string; text: string; at: number; voice?: Voice; pic?: ChatPic };
export type DirectMessage = { id: number; from: string; to: string; text: string; at: number; voice?: Voice; pic?: ChatPic };
export type Notice =
  | { kind: "invite"; from: string; fromName: string; roomCode: string; game: GameKind }
  | { kind: "friendRequest"; from: string; fromName: string }
  | { kind: "friendAccepted"; from: string; fromName: string }
  | { kind: "message"; from: string; fromName: string; text: string }
  | { kind: "groupMessage"; group: string; groupName: string; fromName: string; text: string }
  | { kind: "groupAdded"; group: string; groupName: string; fromName: string };

export type RoomSeat = { playerId: string; name: string; bot: boolean; connected: boolean } | null;
export type RoomView = {
  code: string;
  hostId: string;
  settings: LudoSettings;
  seats: RoomSeat[];
  game: GameState | null;
  /** When the current player's time runs out (ms since 1970), or null. */
  deadline: number | null;
  visibility: "public" | "private";
  entryFee: number;
  /** Coins the host pays to play again (private rooms), 0 if free. */
  rematchFee: number;
  /** After a coin match: coins won, by seat index. */
  prizes: { seat: number; amount: number }[] | null;
  /** Colour of each seat (two-player rooms let players choose). */
  colors: number[];
  /** The last roll was thrown by hand: show the die running over the board. */
  flick?: boolean;
};
export type PublicRoom = { code: string; host: string; settings: LudoSettings; entryFee: number; players: number; playing: boolean };
