// A die that lives on top of the board. On your turn you can drag it and
// flick it (or just tap it); it flies, bounces off the board's edges,
// spins and settles. Other players' rolls are thrown from their corner.
// The number itself always comes from the server.
import { useEffect, useLayoutEffect, useRef, useState } from "react";

const PIPS: Record<number, number[]> = {
  1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8],
};
// yard centres in board units (the board's viewBox starts at -0.45 and is 15.9 wide)
const YARD_CENTER: [number, number][] = [[3, 3], [12, 3], [12, 12], [3, 12]];
const VIEW_MIN = -0.45, VIEW_SIZE = 15.9;

type Props = {
  /** Goes up by one on every roll (from the server). */
  rollsKey: number;
  value: number | null;
  /** Color index of whoever is rolling / about to roll. */
  throwerColor: number;
  color: string;
  canThrow: boolean;
  onThrow: () => void;
  onSettled: () => void;
};

type Motion = { x: number; y: number; vx: number; vy: number; angle: number; spin: number; start: number; resultKnown: boolean };

export function DiceThrow({ rollsKey, value, throwerColor, color, canThrow, onThrow, onSettled }: Props) {
  const wrap = useRef<HTMLDivElement>(null);
  const die = useRef<HTMLDivElement>(null);
  const [face, setFace] = useState(value ?? 6);
  const [moving, setMoving] = useState(false);
  const [atRest, setAtRest] = useState(true);
  const motion = useRef<Motion | null>(null);
  const pos = useRef({ x: 0, y: 0, angle: 0 });
  const drag = useRef<{ id: number; pts: { x: number; y: number; t: number }[] } | null>(null);
  const lastRolls = useRef(rollsKey);
  const valueRef = useRef(value);
  valueRef.current = value;

  const size = () => {
    const w = wrap.current?.clientWidth ?? 300;
    return { w, unit: w / VIEW_SIZE, die: Math.round(w * 0.11) };
  };
  const toPx = (u: number) => (u - VIEW_MIN) * size().unit;
  const center = () => ({ x: toPx(7.5), y: toPx(7.5) });

  const paint = () => {
    const el = die.current;
    if (!el) return;
    const s = size().die;
    el.style.width = el.style.height = `${s}px`;
    el.style.transform = `translate(${pos.current.x - s / 2}px, ${pos.current.y - s / 2}px) rotate(${pos.current.angle}deg)`;
  };

  // start in the middle of the board
  useLayoutEffect(() => {
    pos.current = { ...center(), angle: 0 };
    paint();
    // keep it centred if the board changes size (phone rotated, window resized)
    const ro = new ResizeObserver(() => { if (!motion.current && !drag.current) { pos.current = { ...center(), angle: 0 }; paint(); } });
    if (wrap.current) ro.observe(wrap.current);
    return () => ro.disconnect();
  }, []);

  const startMotion = (x: number, y: number, vx: number, vy: number, resultKnown: boolean) => {
    motion.current = { x, y, vx, vy, angle: pos.current.angle, spin: (Math.random() < 0.5 ? -1 : 1) * (8 + Math.random() * 10), start: performance.now(), resultKnown };
    setMoving(true);
    setAtRest(false);
    if (die.current) die.current.style.transition = "none";
  };

  // physics loop
  useEffect(() => {
    if (!moving) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let lastFace = 0;
    const step = () => {
      const now = performance.now();
      const m = motion.current;
      if (!m) return;
      const { w, die: s } = size();
      const min = s / 2 + 4, max = w - s / 2 - 4;
      m.x += m.vx; m.y += m.vy;
      if (m.x < min) { m.x = min; m.vx = Math.abs(m.vx) * 0.7; }
      if (m.x > max) { m.x = max; m.vx = -Math.abs(m.vx) * 0.7; }
      if (m.y < min) { m.y = min; m.vy = Math.abs(m.vy) * 0.7; }
      if (m.y > max) { m.y = max; m.vy = -Math.abs(m.vy) * 0.7; }
      m.vx *= 0.955; m.vy *= 0.955; m.spin *= 0.955;
      m.angle += m.spin;
      pos.current = { x: m.x, y: m.y, angle: m.angle };
      paint();
      const speed = Math.hypot(m.vx, m.vy);
      const elapsed = now - m.start;
      if (now - lastFace > 75 && speed > 0.6) { setFace(1 + Math.floor(Math.random() * 6)); lastFace = now; }
      const settled = speed < 0.6 && elapsed > 650;
      if (settled && m.resultKnown && valueRef.current) {
        setFace(valueRef.current);
        pos.current.angle = Math.round(m.angle / 90) * 90;
        paint();
        motion.current = null;
        setMoving(false);
        onSettled();
        return;
      }
      if (settled && !m.resultKnown) { m.vx += (Math.random() - 0.5) * 2; m.vy += (Math.random() - 0.5) * 2; } // keep shaking while we wait
      if (elapsed > 3000) { motion.current = null; setMoving(false); if (valueRef.current) setFace(valueRef.current); onSettled(); return; }
      timer = setTimeout(step, 16);
    };
    timer = setTimeout(step, 16);
    return () => clearTimeout(timer);
  }, [moving]);

  // the server reported a roll
  useEffect(() => {
    if (rollsKey === lastRolls.current) return;
    lastRolls.current = rollsKey;
    if (motion.current) { motion.current.resultKnown = true; return; } // our own throw is in the air
    // someone else rolled: throw from their corner toward the middle
    const [cx, cy] = YARD_CENTER[throwerColor] ?? [7.5, 7.5];
    const sx = toPx(cx), sy = toPx(cy);
    const c = center();
    const k = 0.075 + Math.random() * 0.03;
    startMotion(sx, sy, (c.x - sx) * k + (Math.random() - 0.5) * 4, (c.y - sy) * k + (Math.random() - 0.5) * 4, true);
  }, [rollsKey]);

  // shortly after it has settled, glide back to the middle so it never hides a piece
  useEffect(() => {
    if (moving || atRest) return;
    const t = setTimeout(() => {
      const el = die.current;
      if (!el) return;
      el.style.transition = "transform .45s ease";
      pos.current = { ...center(), angle: 0 };
      paint();
      setAtRest(true);
    }, 900);
    return () => clearTimeout(t);
  }, [moving, atRest]);

  // ---- dragging / flicking ----
  const local = (e: React.PointerEvent) => {
    const r = wrap.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top, t: performance.now() };
  };
  const onDown = (e: React.PointerEvent) => {
    if (!canThrow || moving) return;
    e.preventDefault();
    (e.target as Element).setPointerCapture(e.pointerId);
    drag.current = { id: e.pointerId, pts: [local(e)] };
    if (die.current) die.current.style.transition = "none";
  };
  const onMove = (e: React.PointerEvent) => {
    if (!drag.current) return;
    const p = local(e);
    drag.current.pts.push(p);
    if (drag.current.pts.length > 8) drag.current.pts.shift();
    pos.current = { x: p.x, y: p.y, angle: pos.current.angle + 6 };
    paint();
  };
  const onUp = (e: React.PointerEvent) => {
    const d = drag.current;
    drag.current = null;
    if (!d || !canThrow) return;
    const now = local(e);
    const first = d.pts.find((q) => now.t - q.t < 90) ?? d.pts[0];
    const dt = Math.max(16, now.t - first.t);
    let vx = ((now.x - first.x) / dt) * 16, vy = ((now.y - first.y) / dt) * 16;
    const speed = Math.hypot(vx, vy);
    if (speed < 4) {
      // just a tap: give it a random toss
      const a = Math.random() * Math.PI * 2, v = 9 + Math.random() * 5;
      vx = Math.cos(a) * v; vy = Math.sin(a) * v;
    } else if (speed > 30) { vx *= 30 / speed; vy *= 30 / speed; }
    startMotion(pos.current.x, pos.current.y, vx, vy, false);
    onThrow();
  };

  return (
    <div ref={wrap} className="dice-layer">
      <div ref={die} className={`throw-die ${canThrow && !moving ? "ready" : ""}`} style={{ ["--pip" as string]: color }}
        onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}
        role="button" aria-label={canThrow ? "ছক্কা টেনে ছুঁড়ুন বা চাপুন" : `ছক্কা ${face}`}>
        <span className="face">{Array.from({ length: 9 }, (_, i) => <i key={i} className={PIPS[face].includes(i) ? "on" : ""} />)}</span>
      </div>
    </div>
  );
}
