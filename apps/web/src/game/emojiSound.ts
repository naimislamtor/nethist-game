// A different funny sound for every emoji, synthesized (no files to download).
import { audio, level } from "./sfx";

type Pt = [at: number, freq: number]; // seconds from the start of the note, pitch
/** One voice: glides through the pitches; `wob` adds a wobble (Hz, depth), `mouth` a vowel-like filter. */
function voice(at: number, len: number, pts: Pt[], gain: number, type: OscillatorType, o: { wob?: [number, number]; mouth?: Pt[] } = {}) {
  const c = audio(), t = c.currentTime + 0.01 + at, osc = c.createOscillator(), g = c.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(pts[0][1], t);
  for (const [s, f] of pts.slice(1)) osc.frequency.exponentialRampToValueAtTime(f, t + s);
  if (o.wob) {
    const l = c.createOscillator(), d = c.createGain();
    l.frequency.value = o.wob[0]; d.gain.value = o.wob[1];
    l.connect(d).connect(osc.frequency); l.start(t); l.stop(t + len);
  }
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain * level(), t + 0.015);
  g.gain.setValueAtTime(gain * level(), t + len * 0.6);
  g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  if (o.mouth) {
    const f = c.createBiquadFilter();
    f.type = "bandpass"; f.Q.value = 2.5;
    f.frequency.setValueAtTime(o.mouth[0][1], t);
    for (const [s, hz] of o.mouth.slice(1)) f.frequency.linearRampToValueAtTime(hz, t + s);
    osc.connect(f).connect(g);
  } else osc.connect(g);
  g.connect(c.destination);
  osc.start(t); osc.stop(t + len + 0.02);
}
/** A burst of hiss around a pitch: claps, whooshes, crackles. */
function hiss(at: number, len: number, from: number, to: number, gain: number, rise = 0.003) {
  const c = audio(), t = c.currentTime + 0.01 + at, n = Math.ceil(c.sampleRate * len);
  const buf = c.createBuffer(1, n, c.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
  const src = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
  src.buffer = buf; f.type = "bandpass"; f.Q.value = 1;
  f.frequency.setValueAtTime(from, t); f.frequency.exponentialRampToValueAtTime(to, t + len);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain * level(), t + rise);
  g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  src.connect(f).connect(g).connect(c.destination); src.start(t);
}

const SOUNDS: Record<string, () => void> = {
  // a springy "boing" and a ding
  "👍": () => { voice(0, 0.42, [[0, 150], [0.08, 420], [0.4, 230]], 0.4, "triangle", { wob: [22, 70] }); voice(0.4, 0.35, [[0, 1568], [0.3, 1560]], 0.25, "sine"); },
  // "ha ha ha ha haa"
  "😂": () => [430, 400, 440, 380, 330].forEach((f, i) => voice(i * 0.15, i === 4 ? 0.3 : 0.12, [[0, f * 1.15], [0.1, f * 0.8]], 0.7, "sawtooth", { mouth: [[0, 1300], [0.1, 800]] })),
  // a slide whistle: "whoooOOP?"
  "😮": () => { voice(0, 0.6, [[0, 320], [0.5, 1500], [0.6, 1650]], 0.32, "sine", { wob: [7, 18] }); voice(0.62, 0.09, [[0, 900], [0.08, 1900]], 0.3, "sine"); },
  // a sad trombone: "wah wah wah waaaah"
  "😢": () => [311, 294, 277, 262].forEach((f, i) => voice(i * 0.27, i === 3 ? 0.75 : 0.24, [[0, f], [i === 3 ? 0.7 : 0.2, f * (i === 3 ? 0.88 : 0.98)]], 0.6, "sawtooth", { mouth: [[0, 350], [0.1, 1000], [0.24, 400]], ...(i === 3 ? { wob: [6, 9] as [number, number] } : {}) })),
  // a growl and two cross honks
  "😡": () => { voice(0, 0.45, [[0, 95], [0.4, 150]], 0.8, "sawtooth", { wob: [28, 30], mouth: [[0, 400], [0.4, 800]] }); [0.48, 0.68].forEach((at) => { voice(at, 0.15, [[0, 233], [0.14, 225]], 0.22, "square"); voice(at, 0.15, [[0, 294], [0.14, 285]], 0.18, "square"); }); },
  // a rocket whoosh with crackles
  "🔥": () => { hiss(0, 0.65, 300, 4500, 0.9, 0.4); voice(0, 0.6, [[0, 110], [0.55, 700]], 0.2, "sawtooth"); [0.62, 0.7, 0.75, 0.86, 0.93].forEach((at) => hiss(at, 0.05, 3500, 1500, 0.8)); },
  // a small crowd clapping, and a cheeky whistle
  "👏": () => { for (let i = 0; i < 14; i++) hiss(i * 0.075 + Math.random() * 0.03, 0.06, 1100 + Math.random() * 900, 900, 0.9); voice(0.45, 0.5, [[0, 1100], [0.18, 2100], [0.26, 1400], [0.48, 2300]], 0.16, "sine"); },
  // two rubber-duck squeaks and a "ta-daa"
  "🤝": () => { [0, 0.2].forEach((at) => voice(at, 0.15, [[0, 700], [0.06, 1300], [0.14, 800]], 0.25, "square", { mouth: [[0, 1200], [0.14, 1500]] })); voice(0.42, 0.12, [[0, 523], [0.1, 523]], 0.3, "triangle"); [523, 659, 784].forEach((f) => voice(0.56, 0.45, [[0, f], [0.4, f]], 0.17, "triangle")); },
};

export function emojiSound(emoji: string) {
  if (!level()) return;
  try { SOUNDS[emoji]?.(); } catch { /* no audio: fine */ }
}
