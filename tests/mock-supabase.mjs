// Tiny in-memory stand-in for Supabase, for local automated tests only.
// Tokens "tok-N" log in as user N. Unknown database functions return empty results.
import { createServer } from "node:http";
const uid = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
const profiles = new Map(); let pno = 100000;
const ok = (res, v) => { res.writeHead(200, { "content-type": "application/json" }); res.end(JSON.stringify(v)); };
createServer(async (req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*"); res.setHeader("Access-Control-Allow-Headers", "*");
  if (req.method === "OPTIONS") { res.writeHead(204); return res.end(); }
  let body = ""; for await (const ch of req) body += ch;
  const a = body ? JSON.parse(body) : {};
  if (req.url === "/auth/v1/user") { const t = (req.headers.authorization ?? "").replace("Bearer tok-", ""); return ok(res, { id: uid(t), email: `p${t}@x.com`, user_metadata: { display_name: "Player" + t } }); }
  if (req.url.startsWith("/auth/v1/token")) { const n = (a.email ?? "").match(/\d+/)?.[0] ?? "1";
    return ok(res, { access_token: "tok-" + n, token_type: "bearer", expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: "r" + n, user: { id: uid(n), aud: "authenticated", email: a.email, user_metadata: { display_name: "Player" + n }, app_metadata: {}, created_at: new Date().toISOString() } }); }
  const fn = req.url.split("/").pop();
  if (fn === "ensure_profile") { if (!profiles.has(a.p_user)) profiles.set(a.p_user, { coins: 100, no: ++pno }); return ok(res, profiles.get(a.p_user).coins); }
  if (fn === "set_display_name") return ok(res, profiles.get(a.p_user)?.no ?? null);
  if (fn === "refund_unfinished") return ok(res, 0);
  return ok(res, []);
}).listen(Number(process.env.MOCK_PORT ?? 8099), () => console.log("mock supabase on", process.env.MOCK_PORT ?? 8099));
