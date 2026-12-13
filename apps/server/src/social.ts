// Friends and direct chat, stored in Supabase (see supabase/social.sql).
// Only logged-in players can use them; the server checks who is asking.
import { FRIEND_LIMIT, MAX_UNANSWERED, type DirectMessage, type Friend, type Group, type GroupMessage, type Player, type ServerMessage } from "@game/shared";
import { randomUUID } from "node:crypto";
import { AVATAR_MAX_BYTES, VOICE_MAX_BYTES } from "@game/shared";
import { rpc, walletEnabled, WalletError } from "./wallet.js";
import { decode, signedUrls, upload } from "./storage.js";

type Deps = {
  send: (playerId: string, m: ServerMessage) => void;
  isOnline: (playerId: string) => boolean;
  roomCodeOf: (playerId: string) => { code: string; game: "ludo" | "chess" | "sholo" } | null;
};

type FriendRow = { id: string; name: string | null; player_no: number; status: Friend["status"]; last_body: string | null; last_from: string | null; last_at: string | null };
type MsgRow = { id: number; from_user: string; body: string; created_at: string; voice_path?: string | null; voice_ms?: number | null };
type GroupRow = { id: string; name: string; owner: string | null; members: { id: string; name: string | null }[] | null; last_body: string | null; last_from_name: string | null; last_from: string | null; last_at: string | null };
type GroupMsgRow = { id: number; from_user: string | null; from_name: string | null; body: string; created_at: string; voice_path?: string | null; voice_ms?: number | null };

/** Adds playable links to the voice messages among these rows. */
async function voiceLinks<R extends { voice_path?: string | null; voice_ms?: number | null }>(rows: R[]) {
  const withVoice = rows.filter((r) => r.voice_path);
  const urls = await signedUrls("voice", withVoice.map((r) => r.voice_path!)).catch(() => []);
  const map = new Map(withVoice.map((r, i) => [r, urls[i]]));
  return (r: R) => { const url = map.get(r); return url ? { voice: { url, ms: r.voice_ms ?? 0 } } : {}; };
}
/** Use the newer database function, or the older one if supabase/social2.sql has not been run yet. */
async function rpcOr<T>(fn: string, args: Record<string, unknown>, oldFn: string, oldArgs: Record<string, unknown>): Promise<T> {
  try { return await rpc<T>(fn, args); }
  catch (e) {
    if (e instanceof WalletError && e.code.includes("Could not find the function")) return rpc<T>(oldFn, oldArgs);
    throw e;
  }
}
const LIMITS = { p_guest_limit: FRIEND_LIMIT.guest, p_user_limit: FRIEND_LIMIT.user };

export class Social {
  constructor(private deps: Deps) {}

  /** Uploads per player in the last hour (voice + pictures), to keep storage small. */
  private uploads = new Map<string, number[]>();
  private allowUpload(id: string) {
    const now = Date.now();
    const list = (this.uploads.get(id) ?? []).filter((t) => now - t < 3_600_000);
    if (list.length >= 60 || (list.length && now - list[list.length - 1] < 1500)) return false;
    list.push(now);
    this.uploads.set(id, list);
    return true;
  }

  enabled() { return walletEnabled(); }

  /** Local guests (no Supabase account at all) cannot keep friends. Anonymous-account guests can. */
  static hasAccount(p: Player) { return !p.id.startsWith("guest-"); }

  async pushGroups(userId: string) {
    const rows = await rpc<GroupRow[]>("group_list", { p_user: userId });
    const groups: Group[] = rows.map((r) => ({
      id: r.id, name: r.name, owner: r.owner,
      members: (r.members ?? []).map((m) => ({ id: m.id, name: m.name ?? "Player" })),
      last: r.last_body ? { text: r.last_body, fromName: r.last_from_name ?? "", fromMe: r.last_from === userId, at: Date.parse(r.last_at!) } : null,
    }));
    this.deps.send(userId, { type: "groups", groups });
    return groups;
  }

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
    if (!Social.hasAccount(p) || !this.enabled()) return;
    const no = await rpc<number | null>("set_display_name", { p_user: p.id, p_name: p.name }).catch(() => null);
    this.deps.send(p.id, { type: "profile", playerNo: no });
    await this.pushFriends(p.id).catch(() => {});
    await this.pushGroups(p.id).catch((e) => console.error("groups (did you run supabase/social2.sql?)", e.message));
    void this.presenceChanged(p.id);
  }

  async handle(p: Player, msg: { type: string } & Record<string, unknown>): Promise<string | null> {
    if (!Social.hasAccount(p)) return "বন্ধু আর চ্যাটের জন্য আবার Guest হিসেবে ঢুকুন বা লগইন করুন";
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
          const r = await rpcOr<string>("friend_request_limited", { p_from: p.id, p_to: to, ...LIMITS }, "friend_request", { p_from: p.id, p_to: to });
          if (r === "sent") this.deps.send(to, { type: "notify", notice: { kind: "friendRequest", from: p.id, fromName: p.name } });
          if (r === "accepted") this.deps.send(to, { type: "notify", notice: { kind: "friendAccepted", from: p.id, fromName: p.name } });
          await Promise.all([this.pushFriends(p.id), this.pushFriends(to)]);
          return null;
        }
        case "friendRespond": {
          const other = msg.userId as string;
          if (msg.accept) await rpcOr("friend_accept_limited", { p_user: p.id, p_other: other, ...LIMITS }, "friend_respond", { p_user: p.id, p_other: other, p_accept: true });
          else await rpc("friend_respond", { p_user: p.id, p_other: other, p_accept: false });
          if (msg.accept) this.deps.send(other, { type: "notify", notice: { kind: "friendAccepted", from: p.id, fromName: p.name } });
          await Promise.all([this.pushFriends(p.id), this.pushFriends(other)]);
          return null;
        }
        case "dmSend": {
          const to = msg.to as string, text = msg.text as string;
          const [row] = await rpcOr<{ id: number; created_at: string }[]>("send_message_limited", { p_from: p.id, p_to: to, p_body: text, p_max: MAX_UNANSWERED }, "send_message", { p_from: p.id, p_to: to, p_body: text });
          const m: DirectMessage = { id: row.id, from: p.id, to, text, at: Date.parse(row.created_at) };
          this.deps.send(p.id, { type: "dm", message: m });
          this.deps.send(to, { type: "dm", message: m });
          this.deps.send(to, { type: "notify", notice: { kind: "message", from: p.id, fromName: p.name, text: text.slice(0, 80) } });
          await Promise.all([this.pushFriends(p.id), this.pushFriends(to)]);
          return null;
        }
        case "dmHistory": {
          const other = msg.with as string;
          const rows = await rpcOr<MsgRow[]>("messages_with_voice", { p_user: p.id, p_other: other, p_limit: 60 }, "messages_with", { p_user: p.id, p_other: other, p_limit: 60 });
          const v = await voiceLinks(rows);
          this.deps.send(p.id, {
            type: "dmHistory", with: other,
            messages: rows.map((r) => ({ id: r.id, from: r.from_user, to: r.from_user === p.id ? other : p.id, text: r.body, at: Date.parse(r.created_at), ...v(r) })),
          });
          return null;
        }
        case "invite": {
          const to = msg.to as string;
          const where = this.deps.roomCodeOf(p.id);
          if (!where) return "আগে একটা রুম বানান";
          const friends = await rpc<FriendRow[]>("friends_list", { p_user: p.id });
          if (!friends.some((f) => f.id === to && f.status === "friend")) return "শুধু বন্ধুকে ডাকা যায়";
          if (!this.deps.isOnline(to)) return "বন্ধু এখন অনলাইনে নেই";
          this.deps.send(to, { type: "notify", notice: { kind: "invite", from: p.id, fromName: p.name, roomCode: where.code, game: where.game } });
          this.deps.send(p.id, { type: "inviteSent", to, game: where.game });
          return null;
        }
        case "groupCreate": {
          const members = [...new Set(msg.members as string[])].filter((id) => id !== p.id);
          const name = msg.name as string;
          const group = await rpc<string>("create_group", { p_owner: p.id, p_name: name, p_members: members });
          for (const id of members) this.deps.send(id, { type: "notify", notice: { kind: "groupAdded", group, groupName: name, fromName: p.name } });
          await Promise.all([p.id, ...members].map((id) => this.deps.isOnline(id) ? this.pushGroups(id) : null));
          return null;
        }
        case "groupSend": {
          const group = msg.group as string, text = msg.text as string;
          const [row] = await rpc<{ id: number; created_at: string; members: string[] }[]>("group_send", { p_user: p.id, p_group: group, p_body: text });
          const m: GroupMessage = { id: row.id, from: p.id, fromName: p.name, text, at: Date.parse(row.created_at) };
          const groups = await this.pushGroups(p.id);
          const groupName = groups.find((g) => g.id === group)?.name ?? "গ্রুপ";
          for (const id of row.members) {
            this.deps.send(id, { type: "groupMessage", group, message: m });
            if (id !== p.id && this.deps.isOnline(id)) {
              this.deps.send(id, { type: "notify", notice: { kind: "groupMessage", group, groupName, fromName: p.name, text: text.slice(0, 80) } });
              void this.pushGroups(id).catch(() => {});
            }
          }
          return null;
        }
        case "groupHistory": {
          const group = msg.group as string;
          const rows = await rpcOr<GroupMsgRow[]>("group_history_voice", { p_user: p.id, p_group: group, p_limit: 80 }, "group_history", { p_user: p.id, p_group: group, p_limit: 80 });
          const v = await voiceLinks(rows);
          this.deps.send(p.id, {
            type: "groupHistory", group,
            messages: rows.map((r) => ({ id: r.id, from: r.from_user, fromName: r.from_name ?? "Player", text: r.body, at: Date.parse(r.created_at), ...v(r) })),
          });
          return null;
        }
        case "voiceSend": {
          if (!this.allowUpload(p.id)) return "একটু থেমে আবার ভয়েস পাঠান";
          const mime = msg.mime as string, ms = msg.ms as number;
          const bytes = decode(msg.data as string, mime, VOICE_MAX_BYTES);
          if (!bytes) return "ভয়েস মেসেজটা পাঠানো গেল না (খুব বড় বা ভুল ফাইল)";
          const to = msg.to as string | undefined, group = msg.group as string | undefined;
          if (!to === !group) return "কাকে পাঠাবেন বোঝা যায়নি";
          // check permission first, so nobody can fill storage with files they can't send
          if (to) {
            const friends = await rpc<FriendRow[]>("friends_list", { p_user: p.id });
            if (!friends.some((f) => f.id === to && f.status === "friend")) return "শুধু বন্ধুদের সাথে চ্যাট করা যায়";
          }
          const ext = mime.split("/")[1];
          const path = `${p.id}/${randomUUID()}.${ext}`;
          await upload("voice", path, bytes, mime);
          const [url] = await signedUrls("voice", [path]);
          const voice = { url: url ?? "", ms };
          if (to) {
            const [row] = await rpc<{ id: number; created_at: string }[]>("send_voice_limited", { p_from: p.id, p_to: to, p_path: path, p_ms: ms, p_max: MAX_UNANSWERED });
            const m: DirectMessage = { id: row.id, from: p.id, to, text: "🎤", at: Date.parse(row.created_at), voice };
            this.deps.send(p.id, { type: "dm", message: m });
            this.deps.send(to, { type: "dm", message: m });
            this.deps.send(to, { type: "notify", notice: { kind: "message", from: p.id, fromName: p.name, text: "🎤 ভয়েস মেসেজ" } });
            await Promise.all([this.pushFriends(p.id), this.pushFriends(to)]);
          } else {
            const [row] = await rpc<{ id: number; created_at: string; members: string[] }[]>("group_send_voice", { p_user: p.id, p_group: group, p_path: path, p_ms: ms });
            const m: GroupMessage = { id: row.id, from: p.id, fromName: p.name, text: "🎤", at: Date.parse(row.created_at), voice };
            const groups = await this.pushGroups(p.id);
            const groupName = groups.find((g) => g.id === group)?.name ?? "গ্রুপ";
            for (const id of row.members) {
              this.deps.send(id, { type: "groupMessage", group: group!, message: m });
              if (id !== p.id && this.deps.isOnline(id)) {
                this.deps.send(id, { type: "notify", notice: { kind: "groupMessage", group: group!, groupName, fromName: p.name, text: "🎤 ভয়েস মেসেজ" } });
                void this.pushGroups(id).catch(() => {});
              }
            }
          }
          return null;
        }
        case "avatarSet": {
          if (!this.allowUpload(p.id)) return "একটু পরে আবার চেষ্টা করুন";
          const mime = msg.mime as string;
          const bytes = decode(msg.data as string, mime, AVATAR_MAX_BYTES);
          if (!bytes) return "ছবিটা দেওয়া গেল না, অন্য একটা ছবি চেষ্টা করুন";
          await upload("avatars", `${p.id}.img`, bytes, mime, 600);
          this.deps.send(p.id, { type: "avatarSaved", at: Date.now() });
          return null;
        }
        case "groupLeave": {
          const left = await rpc<string[]>("group_leave", { p_user: p.id, p_group: msg.group });
          await Promise.all([p.id, ...left].map((id) => this.deps.isOnline(id) ? this.pushGroups(id) : null));
          return null;
        }
      }
    } catch (e) {
      if (e instanceof WalletError && e.code === "not_friends") return "শুধু বন্ধুদের সাথে চ্যাট করা যায়";
      if (e instanceof WalletError && e.code === "self") return "নিজেকে বন্ধু বানানো যায় না";
      if (e instanceof WalletError && e.code === "limit_me") return p.guest
        ? `Guest-রা ${FRIEND_LIMIT.guest} জনের বেশি বন্ধু রাখতে পারে না। অ্যাকাউন্ট খুললে ${FRIEND_LIMIT.user} জন পর্যন্ত পারবেন`
        : `আপনার বন্ধু তালিকা পূর্ণ (সর্বোচ্চ ${FRIEND_LIMIT.user} জন)`;
      if (e instanceof WalletError && e.code === "limit_them") return "ওনার বন্ধু তালিকা পূর্ণ, এখন অনুরোধ পাঠানো যাবে না";
      if (e instanceof WalletError && e.code === "wait_reply") return "উনি উত্তর না দেওয়া পর্যন্ত আর মেসেজ পাঠানো যাবে না";
      if (e instanceof WalletError && e.code === "not_member") return "আপনি এই গ্রুপে নেই";
      if (e instanceof WalletError && e.code === "bad_members") return "গ্রুপে ১ থেকে ৪৯ জন বন্ধু যোগ করুন";
      if (e instanceof Error && e.message.startsWith("storage")) { console.error(e.message); return "ফাইল রাখার জায়গা এখনো চালু হয়নি (social3.sql চালানো বাকি?)"; }
      console.error("social error", e);
      return "সার্ভারে সমস্যা হয়েছে, আবার চেষ্টা করুন";
    }
    return null;
  }
}
