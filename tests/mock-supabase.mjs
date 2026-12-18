// Tiny in-memory stand-in for Supabase, for local automated tests only.
// Tokens "tok-N" log in as user N. Unknown database functions return empty results.
import { createServer } from "node:http";
const uid = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
const profiles = new Map(); let pno = 100000;
const spyRooms = new Map();
const names = new Map(); const results = [];
const err = (res, message) => { res.writeHead(400, { "content-type": "application/json" }); res.end(JSON.stringify({ code: "P0001", message })); };
const ok = (res, v) => { res.writeHead(200, { "content-type": "application/json" }); res.end(JSON.stringify(v)); };
createServer(async (req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*"); res.setHeader("Access-Control-Allow-Headers", "*");
  if (req.method === "OPTIONS") { res.writeHead(204); return res.end(); }
  let body = ""; for await (const ch of req) body += ch;
  let a = {}; try { a = body ? JSON.parse(body) : {}; } catch { /* a file upload */ }
  if (req.url === "/auth/v1/user") { const t = (req.headers.authorization ?? "").replace("Bearer tok-", ""); return ok(res, { id: uid(t), email: `p${t}@x.com`, user_metadata: { display_name: names.get(uid(t)) ?? "Player" + t } }); }
  if (req.url.startsWith("/auth/v1/admin/users/") && req.method === "PUT") { names.set(req.url.split("/").pop(), a.user_metadata?.display_name); return ok(res, {}); }
  if (req.url.startsWith("/auth/v1/token")) { const n = (a.email ?? a.refresh_token ?? "").match(/\d+/)?.[0] ?? "1";
    return ok(res, { access_token: "tok-" + n, token_type: "bearer", expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: "r" + n, user: { id: uid(n), aud: "authenticated", email: a.email, user_metadata: { display_name: "Player" + n }, app_metadata: {}, created_at: new Date().toISOString() } }); }
  const fn = req.url.split("/").pop();
  if (a.p_owner && !profiles.has(a.p_owner)) profiles.set(a.p_owner, { coins: 100, no: ++pno });
  if (a.p_user && !profiles.has(a.p_user)) profiles.set(a.p_user, { coins: 100, no: ++pno });
  if (fn === "ensure_profile") { if (!profiles.has(a.p_user)) profiles.set(a.p_user, { coins: 100, no: ++pno }); return ok(res, profiles.get(a.p_user).coins); }
  if (fn === "set_display_name") return ok(res, profiles.get(a.p_user)?.no ?? null);
  if (fn === "refund_unfinished") return ok(res, 0);
  // everyone who has logged in is everyone else's friend
  if (fn === "friends_list") return ok(res, [...profiles].filter(([id]) => id !== a.p_user).map(([id, p]) => ({ id, name: "Player" + Number(id.slice(-12)), player_no: p.no, status: "friend", last_body: null, last_from: null, last_at: null })));
  // Who is Spy saved rooms (same rules as supabase/spy_rooms.sql)
  if (fn === "spy_room_create") {
    if ([...spyRooms.values()].filter((r) => r.owner === a.p_owner).length >= a.p_max) return err(res, "too_many_rooms");
    const p = profiles.get(a.p_owner);
    if (!p || p.coins < a.p_fee) return err(res, "not_enough_coins:" + a.p_owner);
    if (spyRooms.has(a.p_code)) return err(res, "duplicate key value violates unique constraint");
    p.coins -= a.p_fee;
    spyRooms.set(a.p_code, { code: a.p_code, owner: a.p_owner, name: a.p_name, visibility: a.p_visibility, password_hash: a.p_password_hash || null, mode: a.p_mode, size: a.p_size, admins: [] });
    return ok(res, p.coins);
  }
  if (fn === "spy_room_get") return ok(res, spyRooms.has(a.p_code) ? [spyRooms.get(a.p_code)] : []);
  if (fn === "spy_room_mine") return ok(res, [...spyRooms.values()].filter((r) => r.owner === a.p_user || r.admins.includes(a.p_user)));
  if (fn === "spy_room_save") { const r = spyRooms.get(a.p_code); if (r) Object.assign(r, { owner: a.p_owner, name: a.p_name, visibility: a.p_visibility, password_hash: a.p_password_hash || null, mode: a.p_mode, size: a.p_size, admins: a.p_admins }); return ok(res, null); }
  if (fn === "spy_room_delete") { const r = spyRooms.get(a.p_code); const gone = !!r && r.owner === a.p_owner; if (gone) spyRooms.delete(a.p_code); return ok(res, gone); }
  if (fn === "record_results") { for (const r of a.p_rows) if (profiles.has(r.user)) results.push({ user: r.user, game: a.p_game, won: !!r.won }); return ok(res, null); }
  if (fn === "player_card") {
    const p = profiles.get(a.p_user); if (!p) return ok(res, null);
    const stats = {}; for (const r of results) if (r.user === a.p_user) { stats[r.game] ??= { game: r.game, played: 0, wins: 0 }; stats[r.game].played++; if (r.won) stats[r.game].wins++; }
    return ok(res, { id: a.p_user, name: names.get(a.p_user) ?? "Player" + Number(a.p_user.slice(-12)), playerNo: p.no, friend: a.p_viewer === a.p_user ? null : "friend", stats: Object.values(stats) });
  }
  if (fn === "send_pic_limited" || fn === "group_send_pic") return ok(res, [{ id: Date.now(), created_at: new Date().toISOString(), members: [a.p_user] }]);
  if (fn === "delete_old_chat") return ok(res, []);
  if (fn === "coins_of") return ok(res, profiles.get(a.p_user)?.coins ?? 0);
  return ok(res, []);
}).listen(Number(process.env.MOCK_PORT ?? 8099), () => console.log("mock supabase on", process.env.MOCK_PORT ?? 8099));
