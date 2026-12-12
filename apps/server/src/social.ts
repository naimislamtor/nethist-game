// Friends and direct chat, stored in Supabase (see supabase/social.sql).
// Only logged-in players can use them; the server checks who is asking.
import type { DirectMessage, Friend, Player, ServerMessage } from "@game/shared";
import { rpc, walletEnabled, WalletError } from "./wallet.js";

type Deps = {
  send: (playerId: string, m: ServerMessage) => void;
  isOnline: (playerId: string) => boolean;
  roomCodeOf: (playerId: string) => string | null;
};

type FriendRow = { id: string; name: string | null; player_no: number; status: Friend["status"]; last_body: string | null; last_from: string | null; last_at: string | null };
type MsgRow = { id: number; from_user: string; body: string; created_at: string };

export class Social {
  constructor(private deps: Deps) {}

  enabled() { return walletEnabled(); }

  /** Push the friend list to a player (with who is online right now). */
  async pushFriends(userId: string) {
    const rows = await rpc<FriendRow[]>("friends_list", { p_user: userId });
    const friends: Friend[] = rows.map((r) => ({
      id: r.id, name: r.name ?? "Player", playerNo: r.player_no, status: r.status,
      online: this.deps.isOnline(r.id),
      last: r.last_body ? { text: r.last_body, fromMe: r.last_from === userId, at: Date.parse(r.last_at!) } : null,
    }));
    this.deps.send(userId, { type: "friends", friends });
    return friends;
  }

  /** Someone came online or went offline: refresh their friends' lists. */
  async presenceChanged(userId: string) {
    if (!this.enabled()) return;
    const rows = await rpc<FriendRow[]>("friends_list", { p_user: userId }).catch(() => []);
    for (const r of rows) if (r.status === "friend" && this.deps.isOnline(r.id)) void this.pushFriends(r.id).catch(() => {});
  }

  async onConnect(p: Player) {
    if (p.guest || !this.enabled()) return;
    const no = await rpc<number | null>("set_display_name", { p_user: p.id, p_name: p.name }).catch(() => null);
    this.deps.send(p.id, { type: "profile", playerNo: no });
    await this.pushFriends(p.id).catch(() => {});
    void this.presenceChanged(p.id);
  }

  async handle(p: Player, msg: { type: string } & Record<string, unknown>): Promise<string | null> {
    if (p.guest) return "বন্ধু আর চ্যাটের জন্য লগইন করুন";
    if (!this.enabled()) return "বন্ধু ব্যবস্থা এখনো চালু হয়নি";
    try {
      switch (msg.type) {
        case "friendSearch": {
          const rows = await rpc<{ id: string; name: string | null; player_no: number }[]>("search_players", { p_user: p.id, p_query: msg.q });
          this.deps.send(p.id, { type: "searchResults", players: rows.map((r) => ({ id: r.id, name: r.name ?? "Player", playerNo: r.player_no })) });
          return null;
        }
        case "friendRequest": {
          const to = msg.userId as string;
          const r = await rpc<string>("friend_request", { p_from: p.id, p_to: to });
          if (r === "sent") this.deps.send(to, { type: "notify", notice: { kind: "friendRequest", from: p.id, fromName: p.name } });
          if (r === "accepted") this.deps.send(to, { type: "notify", notice: { kind: "friendAccepted", from: p.id, fromName: p.name } });
          await Promise.all([this.pushFriends(p.id), this.pushFriends(to)]);
          return null;
        }
        case "friendRespond": {
          const other = msg.userId as string;
          await rpc("friend_respond", { p_user: p.id, p_other: other, p_accept: msg.accept });
          if (msg.accept) this.deps.send(other, { type: "notify", notice: { kind: "friendAccepted", from: p.id, fromName: p.name } });
          await Promise.all([this.pushFriends(p.id), this.pushFriends(other)]);
          return null;
        }
        case "dmSend": {
          const to = msg.to as string, text = msg.text as string;
          const [row] = await rpc<{ id: number; created_at: string }[]>("send_message", { p_from: p.id, p_to: to, p_body: text });
          const m: DirectMessage = { id: row.id, from: p.id, to, text, at: Date.parse(row.created_at) };
          this.deps.send(p.id, { type: "dm", message: m });
          this.deps.send(to, { type: "dm", message: m });
          this.deps.send(to, { type: "notify", notice: { kind: "message", from: p.id, fromName: p.name, text: text.slice(0, 80) } });
          await Promise.all([this.pushFriends(p.id), this.pushFriends(to)]);
          return null;
        }
        case "dmHistory": {
          const other = msg.with as string;
          const rows = await rpc<MsgRow[]>("messages_with", { p_user: p.id, p_other: other, p_limit: 60 });
          this.deps.send(p.id, {
            type: "dmHistory", with: other,
            messages: rows.map((r) => ({ id: r.id, from: r.from_user, to: r.from_user === p.id ? other : p.id, text: r.body, at: Date.parse(r.created_at) })),
          });
          return null;
        }
        case "invite": {
          const to = msg.to as string;
          const code = this.deps.roomCodeOf(p.id);
          if (!code) return "আগে একটা রুম বানান";
          const friends = await rpc<FriendRow[]>("friends_list", { p_user: p.id });
          if (!friends.some((f) => f.id === to && f.status === "friend")) return "শুধু বন্ধুকে ডাকা যায়";
          if (!this.deps.isOnline(to)) return "বন্ধু এখন অনলাইনে নেই";
          this.deps.send(to, { type: "notify", notice: { kind: "invite", from: p.id, fromName: p.name, roomCode: code, game: "ludo" } });
          return null;
        }
      }
    } catch (e) {
      if (e instanceof WalletError && e.code === "not_friends") return "শুধু বন্ধুদের সাথে চ্যাট করা যায়";
      if (e instanceof WalletError && e.code === "self") return "নিজেকে বন্ধু বানানো যায় না";
      console.error("social error", e);
      return "সার্ভারে সমস্যা হয়েছে, আবার চেষ্টা করুন";
    }
    return null;
  }
}
