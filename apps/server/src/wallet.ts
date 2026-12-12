// Coins live in Supabase (see supabase/coins.sql). Only this server can change
// them: it calls database functions with the SECRET key, which is read from the
// server's environment and never sent to the app.
import { config } from "./config.js";

export const walletEnabled = () => Boolean(config.supabaseUrl && config.supabaseSecretKey);

export class WalletError extends Error {
  constructor(public code: string, public userId?: string) { super(code); }
}

export async function rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  if (!walletEnabled()) throw new WalletError("wallet_off");
  const res = await fetch(`${config.supabaseUrl}/rest/v1/rpc/${fn}`, {
    method: "POST",
    headers: { apikey: config.supabaseSecretKey!, "Content-Type": "application/json" },
    body: JSON.stringify(args),
    signal: AbortSignal.timeout(8000),
  });
  const text = await res.text();
  if (!res.ok) {
    let msg = text;
    try { msg = (JSON.parse(text) as { message?: string }).message ?? text; } catch { /* keep text */ }
    const [code, userId] = msg.split(":");
    throw new WalletError(["not_enough_coins", "not_friends", "self", "limit_me", "limit_them", "wait_reply", "not_member", "bad_members"].includes(code) ? code : `db_error ${res.status} ${msg.slice(0, 120)}`, userId);
  }
  return (text ? JSON.parse(text) : null) as T;
}

export const wallet = {
  /** Balance; the first call for a user creates their profile with the 100 coin bonus. */
  ensure: (userId: string, name: string) => rpc<number>("ensure_profile", { p_user: userId, p_name: name }),
  spend: (userId: string, amount: number, reason: string) => rpc<number>("spend_coins", { p_user: userId, p_amount: amount, p_reason: reason }),
  startMatch: (room: string, fee: number, players: string[]) => rpc<string>("start_match", { p_room: room, p_fee: fee, p_players: players }),
  finishMatch: (matchId: string, payouts: { user: string; amount: number }[]) => rpc<null>("finish_match", { p_match: matchId, p_payouts: payouts }),
  refundMatch: (matchId: string) => rpc<null>("refund_match", { p_match: matchId }),
  /** Guest (anonymous) players get a profile with no coins, so they can have friends. */
  ensureGuest: (userId: string, name: string) => rpc<null>("ensure_guest_profile", { p_user: userId, p_name: name }),
  refundUnfinished: () => rpc<number>("refund_unfinished", {}),
};
