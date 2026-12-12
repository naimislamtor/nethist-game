// Messages shared by the web/Android client and the game server.
// The server validates every incoming message with these schemas:
// never trust the client for coins, scores or match results.
import { z } from "zod";

export const PROTOCOL_VERSION = 1;

// ---- client -> server ----
export const ClientMessage = z.discriminatedUnion("type", [
  // token: Supabase login token. Without it the player joins as a guest.
  z.object({
    type: z.literal("hello"),
    protocol: z.number().int(),
    name: z.string().trim().min(1).max(24),
    token: z.string().max(4096).optional(),
  }),
  z.object({ type: z.literal("ping"), t: z.number() }),
  z.object({ type: z.literal("chat"), text: z.string().trim().min(1).max(200) }),
]);
export type ClientMessage = z.infer<typeof ClientMessage>;

// ---- server -> client ----
export type Player = { id: string; name: string; guest: boolean };

export type ServerMessage =
  | { type: "welcome"; you: Player; online: Player[] }
  | { type: "pong"; t: number; serverTime: number }
  | { type: "presence"; online: Player[] }
  | { type: "chat"; from: Player; text: string; at: number }
  | { type: "error"; code: string; message: string };
