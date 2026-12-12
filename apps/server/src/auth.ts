// Checks a Supabase login token by asking Supabase who it belongs to.
// Needs only the public URL + publishable key; no secret key involved.
import { config } from "./config.js";

export type AuthUser = { id: string; name: string };

export const authEnabled = () => Boolean(config.supabaseUrl && config.supabasePublishableKey);

export async function verifyToken(token: string): Promise<AuthUser | null> {
  if (!authEnabled()) return null;
  try {
    const res = await fetch(`${config.supabaseUrl}/auth/v1/user`, {
      headers: { apikey: config.supabasePublishableKey!, Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return null;
    const u = (await res.json()) as { id: string; email?: string; user_metadata?: { display_name?: string } };
    const name = (u.user_metadata?.display_name || u.email?.split("@")[0] || "Player").slice(0, 24);
    return { id: u.id, name };
  } catch {
    return null;
  }
}
