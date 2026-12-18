// A round avatar: the player's profile picture if they set one, otherwise the
// first letter of the name on a colour picked from the name.
import { useState, useSyncExternalStore } from "react";
import { avatarUrl } from "@game/shared";

const HUES = [265, 330, 200, 150, 25, 45, 290, 180];
const SUPABASE = import.meta.env.VITE_SUPABASE_URL as string | undefined;

// players without a picture (so we don't ask again), and pictures changed just now
const missing = new Set<string>();
const version = new Map<string, number>();
const listeners = new Set<() => void>();
let tick = 0;
export function avatarChanged(id: string) {
  version.set(id, Date.now());
  missing.delete(id);
  tick++;
  listeners.forEach((l) => l());
}
const subscribe = (l: () => void) => { listeners.add(l); return () => listeners.delete(l); };

export function pictureUrl(id: string | null | undefined) {
  if (!SUPABASE || !id || id.startsWith("guest-") || id.startsWith("bot-") || missing.has(id)) return null;
  const v = version.get(id);
  return avatarUrl(SUPABASE, id) + (v ? `?v=${v}` : "");
}

/** Picture or letter, filling its parent circle. */
export function Face({ id, name }: { id?: string | null; name: string }) {
  useSyncExternalStore(subscribe, () => tick);
  const [, setFailed] = useState(0);
  const url = pictureUrl(id);
  // the letter stays underneath, so there is never an empty circle while a picture loads
  return (
    <>
      {name.trim().charAt(0).toUpperCase() || "?"}
      {url && <img className="face-img" src={url} alt="" loading="lazy" draggable={false}
        onError={() => { missing.add(id!); setFailed((n) => n + 1); }} />}
    </>
  );
}

/** tap: tapping the picture opens this player's profile card. */
export function Avatar({ id, name, size = 44, online, tap }: { id?: string | null; name: string; size?: number; online?: boolean; tap?: boolean }) {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const hue = HUES[h % HUES.length];
  return (
    <span className={`av ${tap && id ? "tappable" : ""}`} {...(tap && id ? { "data-pid": id, "data-pname": name } : {})} style={{ width: size, height: size, fontSize: size * 0.45, background: `linear-gradient(145deg, hsl(${hue} 85% 62%), hsl(${hue} 70% 38%))` }}>
      <Face id={id} name={name} />
      {online !== undefined && <i className={`av-dot ${online ? "on" : ""}`} />}
    </span>
  );
}
