// Chess (international / FIDE rules). Only types and settings live here: the
// rules themselves run on the server, which sends each player their legal moves.

/** 5 minutes each, +5 seconds after every move. */
export const CHESS_CLOCK = { baseMs: 5 * 60_000, incrementMs: 5_000 } as const;
/** Quick reactions players can send during a game. */
export const CHESS_EMOJIS = ["👍", "😂", "😮", "😢", "😡", "🔥", "👏", "🤝"] as const;

export type ChessColor = "w" | "b";
export type ChessResultReason =
  | "checkmate" | "resign" | "timeout" | "stalemate" | "agreement"
  | "repetition" | "fifty" | "material" | "timeout_material" | "left";

export type ChessView = {
  code: string;
  hostId: string;
  visibility: "public" | "private";
  /** [white, black] */
  players: ({ id: string; name: string; connected: boolean } | null)[];
  status: "waiting" | "playing" | "over";
  fen: string;
  /** moves so far, in short notation (e4, Nf3, O-O …) */
  moves: string[];
  lastMove: { from: string; to: string } | null;
  turn: ChessColor;
  inCheck: boolean;
  /** time left (ms) at the start of this turn; the running side has already used `elapsed` ms of it */
  clock: { w: number; b: number; running: ChessColor | null; elapsed: number };
  /** my legal moves now, as "from" -> ["to", …] (only for the player to move) */
  legal: Record<string, string[]>;
  drawOffer: ChessColor | null;
  result: { winner: ChessColor | null; reason: ChessResultReason } | null;
  /** players who want to play again */
  rematch: string[];
  chat: { from: string; name: string; text: string; at: number }[];
  /** game number in this room (goes up on each rematch) */
  game: number;
};

export type PublicChess = { code: string; host: string };
