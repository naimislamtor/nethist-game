// Tiny synthesized sounds (no files to download): wooden "tok" for a move, a sharper hit for a capture.
let ctx: AudioContext | null = null;

// ---- the player's sound setting (on/off + volume), kept on this device, for every game ----
type SoundSetting = { on: boolean; volume: number };
const KEY = "nethist-sound";
let setting: SoundSetting = (() => {
  try { const v = JSON.parse(localStorage.getItem(KEY) ?? "null"); if (v && typeof v.on === "boolean" && typeof v.volume === "number") return v; } catch { /* default */ }
  return { on: true, volume: 0.8 };
})();
const soundSubs = new Set<() => void>();
export const getSound = () => setting;
export function setSound(next: Partial<SoundSetting>) {
  setting = { ...setting, ...next, volume: Math.min(1, Math.max(0, next.volume ?? setting.volume)) };
  try { localStorage.setItem(KEY, JSON.stringify(setting)); } catch { /* private mode */ }
  soundSubs.forEach((f) => f());
}
export const subscribeSound = (f: () => void) => { soundSubs.add(f); return () => { soundSubs.delete(f); }; };
/** volume 0..1 → loudness (ears hear volume on a curve, so a square feels even) */
const level = () => (setting.on ? setting.volume * setting.volume * 1.6 : 0);

export function unlockSound() { try { void audio().resume(); } catch { /* no audio */ } }

function audio() {
  ctx ??= new AudioContext();
  if (ctx.state === "suspended") void ctx.resume();
  return ctx;
}

/** A short burst of filtered noise: card swish, paper flick. */
function noise(ms: number, gain: number, from = 3000, to = 800) {
  const k = level();
  if (!k) return;
  try {
    const c = audio(), t = c.currentTime, len = Math.ceil((c.sampleRate * ms) / 1000);
    const buf = c.createBuffer(1, len, c.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    src.buffer = buf;
    f.type = "bandpass"; f.Q.value = 0.8;
    f.frequency.setValueAtTime(from, t); f.frequency.exponentialRampToValueAtTime(to, t + ms / 1000);
    g.gain.setValueAtTime(gain * k, t); g.gain.exponentialRampToValueAtTime(0.0001, t + ms / 1000);
    src.connect(f).connect(g).connect(c.destination);
    src.start(t);
  } catch { /* no audio: fine */ }
}

function tone(freq: number, ms: number, gain: number, type: OscillatorType = "triangle", slide = 0.6) {
  const k = level();
  if (!k) return;
  gain *= k;
  try {
    const c = audio();
    const t = c.currentTime, o = c.createOscillator(), g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    o.frequency.exponentialRampToValueAtTime(freq * slide, t + ms / 1000);
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + ms / 1000);
    o.connect(g).connect(c.destination);
    o.start(t);
    o.stop(t + ms / 1000 + 0.02);
  } catch { /* no audio: fine */ }
}
export const sfx = {
  step: () => tone(760, 55, 0.12, "triangle", 0.8),
  dice: () => { for (let i = 0; i < 4; i++) setTimeout(() => tone(240 + Math.random() * 160, 40, 0.1, "square", 0.7), i * 70); },
  diceLand: () => tone(180, 90, 0.2, "triangle", 0.5),
  home: () => [784, 988, 1175].forEach((f, i) => setTimeout(() => tone(f, 160, 0.1, "sine", 1), i * 90)),
  move: () => tone(520, 90, 0.18),
  capture: () => { tone(300, 160, 0.25, "square", 0.4); setTimeout(() => tone(700, 90, 0.12), 40); },
  /** a sad falling "wah-wah" for a piece that was captured */
  cry: () => [520, 440, 330].forEach((f, i) => setTimeout(() => tone(f, 260, 0.1, "sine", 0.82), i * 200)),
  /** a short pop when someone sends an emoji */
  emoji: () => { tone(660, 70, 0.12, "sine", 1.5); setTimeout(() => tone(990, 90, 0.1, "sine", 1.2), 60); },
  win: () => [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => tone(f, 220, 0.12, "sine", 1), i * 120)),
};

/** A few bits of confetti for a win. */
export const CONFETTI = Array.from({ length: 22 }, (_, i) => ({
  left: (i * 37) % 100, delay: (i % 7) * 0.12, dur: 1.6 + (i % 5) * 0.25, color: ["#fde047", "#f472b6", "#60a5fa", "#4ade80", "#fb923c"][i % 5], rot: (i * 47) % 360,
}));
export const sfx2 = {
  draw: () => tone(380, 70, 0.12, "sine", 1.3),
  turn: () => { tone(880, 120, 0.1, "sine", 1); setTimeout(() => tone(1175, 140, 0.1, "sine", 1), 110); },
  alarm: () => tone(660, 200, 0.16, "square", 1.4),
};

/** Card game sounds (Rongberong). */
export const cardSfx = {
  play: () => { noise(140, 0.5, 4200, 900); setTimeout(() => tone(240, 60, 0.18, "triangle", 0.7), 110); },
  draw: () => noise(90, 0.35, 2400, 1200),
  skip: () => { tone(500, 110, 0.14, "square", 0.5); setTimeout(() => tone(360, 140, 0.12, "square", 0.5), 120); },
  reverse: () => { tone(400, 140, 0.12, "sine", 1.8); setTimeout(() => tone(720, 160, 0.12, "sine", 0.55), 150); },
  plus: () => { tone(160, 220, 0.3, "sawtooth", 0.45); setTimeout(() => noise(160, 0.5, 1500, 300), 40); },
  wild: () => [523, 659, 784, 988, 1175].forEach((f, i) => setTimeout(() => tone(f, 140, 0.08, "sine", 1), i * 55)),
  one: () => { tone(880, 120, 0.16, "square", 1); setTimeout(() => tone(1175, 220, 0.16, "square", 1), 130); },
  caught: () => [700, 500, 700, 500].forEach((f, i) => setTimeout(() => tone(f, 110, 0.14, "square", 1), i * 120)),
};
