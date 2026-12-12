// A round avatar with the first letter of the name, coloured from the name.
const HUES = [265, 330, 200, 150, 25, 45, 290, 180];

export function Avatar({ name, size = 44, online }: { name: string; size?: number; online?: boolean }) {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const hue = HUES[h % HUES.length];
  return (
    <span className="av" style={{ width: size, height: size, fontSize: size * 0.45, background: `linear-gradient(145deg, hsl(${hue} 85% 62%), hsl(${hue} 70% 38%))` }}>
      {name.trim().charAt(0).toUpperCase() || "?"}
      {online !== undefined && <i className={`av-dot ${online ? "on" : ""}`} />}
    </span>
  );
}
