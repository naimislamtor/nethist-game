// Tiny synthesized sounds (no files to download): wooden "tok" for a move, a sharper hit for a capture.
let ctx: AudioContext | null = null;
function tone(freq: number, ms: number, gain: number, type: OscillatorType = "triangle", slide = 0.6) {
  try {
    ctx ??= new AudioContext();
    if (ctx.state === "suspended") void ctx.resume();
    const t = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    o.frequency.exponentialRampToValueAtTime(freq * slide, t + ms / 1000);
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + ms / 1000);
    o.connect(g).connect(ctx.destination);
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
