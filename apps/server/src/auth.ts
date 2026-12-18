// Checks a Supabase login token by asking Supabase who it belongs to.
// Needs only the public URL + publishable key; no secret key involved.
import { config } from "./config.js";

export type AuthUser = { id: string; name: string; anonymous: boolean; /** Google profile picture, if they signed in with Google */ picture?: string };

export const authEnabled = () => Boolean(config.supabaseUrl && config.supabasePublishableKey);

export async function verifyToken(token: string): Promise<AuthUser | null> {
  if (!authEnabled()) return null;
  try {
    const res = await fetch(`${config.supabaseUrl}/auth/v1/user`, {
      headers: { apikey: config.supabasePublishableKey!, Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return null;
    const u = (await res.json()) as { id: string; email?: string; is_anonymous?: boolean; user_metadata?: { display_name?: string; full_name?: string; name?: string; avatar_url?: string; picture?: string } };
    const name = (u.user_metadata?.display_name || u.user_metadata?.full_name || u.user_metadata?.name || u.email?.split("@")[0] || "Guest").slice(0, 24);
    return { id: u.id, name, anonymous: Boolean(u.is_anonymous), picture: u.user_metadata?.avatar_url || u.user_metadata?.picture };
  } catch {
    return null;
  }
}

/** Changes the name saved on the login account (server only, uses the secret key). */
export async function saveAccountName(userId: string, name: string): Promise<boolean> {
  if (!config.supabaseUrl || !config.supabaseSecretKey) return false;
  try {
    const res = await fetch(`${config.supabaseUrl}/auth/v1/admin/users/${userId}`, {
      method: "PUT",
      headers: { apikey: config.supabaseSecretKey, Authorization: `Bearer ${config.supabaseSecretKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ user_metadata: { display_name: name } }),
      signal: AbortSignal.timeout(8000),
    });
    return res.ok;
  } catch {
    return false;
  }
}
