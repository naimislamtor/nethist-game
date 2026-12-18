// Files in Supabase Storage (voice messages, profile pictures). Only this server
// writes them, with the SECRET key. Voice files are private: players get links
// that stop working after a few days.
import { config } from "./config.js";
import { walletEnabled } from "./wallet.js";

const base = () => `${config.supabaseUrl}/storage/v1`;
const headers = () => ({ apikey: config.supabaseSecretKey!, Authorization: `Bearer ${config.supabaseSecretKey}` });
const LINK_SECONDS = 7 * 24 * 3600;

export const storageEnabled = walletEnabled;

export async function upload(bucket: string, path: string, bytes: Buffer, mime: string, cacheSeconds = 3600) {
  const res = await fetch(`${base()}/object/${bucket}/${path}`, {
    method: "POST",
    headers: { ...headers(), "Content-Type": mime, "x-upsert": "true", "cache-control": `max-age=${cacheSeconds}` },
    body: new Uint8Array(bytes),
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`storage upload ${res.status} ${(await res.text()).slice(0, 160)}`);
}

/** Deletes files (no error if some are already gone). */
export async function removeFiles(bucket: string, paths: string[]) {
  for (let i = 0; i < paths.length; i += 500) {
    const res = await fetch(`${base()}/object/${bucket}`, {
      method: "DELETE",
      headers: { ...headers(), "Content-Type": "application/json" },
      body: JSON.stringify({ prefixes: paths.slice(i, i + 500) }),
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) throw new Error(`storage delete ${res.status} ${(await res.text()).slice(0, 160)}`);
  }
}

/** Short-lived links for private files, in the same order as the paths. */
export async function signedUrls(bucket: string, paths: string[]): Promise<(string | null)[]> {
  if (!paths.length) return [];
  const res = await fetch(`${base()}/object/sign/${bucket}`, {
    method: "POST",
    headers: { ...headers(), "Content-Type": "application/json" },
    body: JSON.stringify({ expiresIn: LINK_SECONDS, paths }),
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`storage sign ${res.status} ${(await res.text()).slice(0, 160)}`);
  const rows = (await res.json()) as { path: string; signedURL: string | null; error?: string | null }[];
  const byPath = new Map(rows.map((r) => [r.path, r.signedURL]));
  return paths.map((p) => { const u = byPath.get(p); return u ? `${base()}${u.startsWith("/") ? "" : "/"}${u}` : null; });
}

/** Checks that base64 data really is the kind of file it claims to be. */
export function decode(data: string, mime: string, maxBytes: number): Buffer | null {
  const b = Buffer.from(data, "base64");
  if (b.length < 50 || b.length > maxBytes) return null;
  const hex = b.subarray(0, 12).toString("hex");
  const ok =
    mime === "image/webp" ? hex.startsWith("52494646") && b.subarray(8, 12).toString() === "WEBP"
    : mime === "image/jpeg" ? hex.startsWith("ffd8ff")
    : mime === "audio/webm" ? hex.startsWith("1a45dfa3")
    : mime === "audio/ogg" ? hex.startsWith("4f676753")
    : mime === "audio/mp4" ? b.subarray(4, 8).toString() === "ftyp"
    : mime === "audio/mpeg" ? hex.startsWith("494433") || hex.startsWith("fff")
    : mime === "audio/aac" ? hex.startsWith("fff")
    : false;
  return ok ? b : null;
}
