// A die that rests beside the player whose turn it is (next to their name
// panel). On your turn, tap it and it spins right where it is; drag and flick it
// and it runs over the board, bounces off the edges and settles, then goes back
// beside whoever plays next. The number itself always comes from the server.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { t } from "../i18n";
import { sfx } from "./sfx";

const PIPS: Record<number, number[]> = {
  1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8],
};

type Props = {
  /** Goes up by one on every roll (from the server). */
  rollsKey: number;
  value: number | null;
  /** Color index of whoever is rolling / about to roll; its panel holds [data-dice-anchor]. */
  throwerColor: number;
  /** Color index of whoever made the last roll, and whether they threw it by hand. */
  rollerColor: number;
  flick: boolean;
  board: React.RefObject<HTMLElement | null>;
  color: string;
  canThrow: boolean;
  onThrow: (flick: boolean) => void;
  onSettled: () => void;
};

type Motion = { x: number; y: number; vx: number; vy: number; angle: number; spin: number; start: number; resultKnown: boolean; inside: boolean; still: boolean };

export function DiceThrow({ rollsKey, value, throwerColor, rollerColor, flick, board, color, canThrow, onThrow, onSettled }: Props) {
  const wrap = useRef<HTMLDivElement>(null);
  const die = useRef<HTMLDivElement>(null);
  const [face, setFace] = useState(value ?? 6);
  const [moving, setMoving] = useState(false);
  const [atRest, setAtRest] = useState(true);
  const motion = useRef<Motion | null>(null);
  const pos = useRef({ x: 0, y: 0, angle: 0 });
  const drag = useRef<{ id: number; x0: number; y0: number; pts: { x: number; y: number; t: number }[] } | null>(null);
  const lastRolls = useRef(rollsKey);
  const wasStill = useRef(false);
  const valueRef = useRef(value);
  valueRef.current = value;

  const thrower = useRef(throwerColor);
  thrower.current = throwerColor;

  // the board's box, in this layer's pixels
  const boardBox = () => {
    const w = wrap.current?.getBoundingClientRect();
    const b = board.current?.getBoundingClientRect();
    if (!w || !b) return { left: 0, top: 0, right: 300, bottom: 300, w: 300 };
    return { left: b.left - w.left, top: b.top - w.top, right: b.right - w.left, bottom: b.bottom - w.top, w: b.width };
  };
  const size = () => ({ die: Math.round(Math.min(boardBox().w * 0.11, 46)) });
  const center = () => { const b = boardBox(); return { x: (b.left + b.right) / 2, y: (b.top + b.bottom) / 2 }; };
  // resting place: the slot in the current thrower's panel
  const anchor = (who = thrower.current) => {
    const w = wrap.current?.getBoundingClientRect();
    const a = wrap.current?.parentElement?.querySelector(`[data-dice-anchor="${who}"]`)?.getBoundingClientRect();
    if (!w || !a) return center();
    return { x: a.left - w.left + a.width / 2, y: a.top - w.top + a.height / 2 };
  };

  const paint = () => {
    const el = die.current;
    if (!el) return;
    const s = size().die;
    el.style.width = el.style.height = `${s}px`;
    el.style.transform = `translate(${pos.current.x - s / 2}px, ${pos.current.y - s / 2}px) rotate(${pos.current.angle}deg)`;
  };

  // start beside the current thrower
  useLayoutEffect(() => {
    pos.current = { ...anchor(), angle: 0 };
    paint();
    // stay in place if the layout changes size (phone rotated, window resized)
    const ro = new ResizeObserver(() => { if (!motion.current && !drag.current) { pos.current = { ...anchor(), angle: 0 }; paint(); } });
    if (wrap.current) ro.observe(wrap.current);
    return () => ro.disconnect();
  }, []);

  // turn passed to someone else while the die is resting: slide over to them
  useEffect(() => {
    if (motion.current || drag.current || !atRest) return;
    const el = die.current;
    if (el) el.style.transition = "transform .45s ease";
    pos.current = { ...anchor(), angle: 0 };
    paint();
  }, [throwerColor]);

  const startMotion = (x: number, y: number, vx: number, vy: number, resultKnown: boolean, still = false) => {
    wasStill.current = still;
    motion.current = { x, y, vx, vy, angle: pos.current.angle, spin: (Math.random() < 0.5 ? -1 : 1) * (still ? 34 + Math.random() * 8 : 8 + Math.random() * 10), start: performance.now(), resultKnown, inside: still, still };
    setMoving(true);
    sfx.dice();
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
      const { die: s } = size();
      const b = boardBox();
      const x0 = b.left + s / 2 + 4, x1 = b.right - s / 2 - 4, y0 = b.top + s / 2 + 4, y1 = b.bottom - s / 2 - 4;
      if (!m.still) { m.x += m.vx; m.y += m.vy; }
      if (!m.inside) {
        // still flying in from the side: steer onto the board
        if (m.x > x0 && m.x < x1 && m.y > y0 && m.y < y1) m.inside = true;
        else {
          const c = center();
          const d = Math.hypot(c.x - m.x, c.y - m.y) || 1;
          const v = Math.max(9, Math.hypot(m.vx, m.vy));
          m.vx = m.vx * 0.75 + ((c.x - m.x) / d) * v * 0.25;
          m.vy = m.vy * 0.75 + ((c.y - m.y) / d) * v * 0.25;
        }
      }
      if (m.inside && !m.still) {
        if (m.x < x0) { m.x = x0; m.vx = Math.abs(m.vx) * 0.7; }
        if (m.x > x1) { m.x = x1; m.vx = -Math.abs(m.vx) * 0.7; }
        if (m.y < y0) { m.y = y0; m.vy = Math.abs(m.vy) * 0.7; }
        if (m.y > y1) { m.y = y1; m.vy = -Math.abs(m.vy) * 0.7; }
        m.vx *= 0.955; m.vy *= 0.955;
      }
      m.spin *= 0.955;
      m.angle += m.spin;
      pos.current = { x: m.x, y: m.y, angle: m.angle };
      paint();
      const speed = Math.hypot(m.vx, m.vy);
      const elapsed = now - m.start;
      if (now - lastFace > 75 && (m.still ? Math.abs(m.spin) > 3 : speed > 0.6)) { setFace(1 + Math.floor(Math.random() * 6)); lastFace = now; }
      if (m.still && !m.resultKnown) m.spin = Math.sign(m.spin) * Math.max(Math.abs(m.spin), 14); // keep turning while we wait
      const settled = m.still ? Math.abs(m.spin) < 3 && elapsed > 650 : m.inside && speed < 0.6 && elapsed > 650;
      if (settled && m.resultKnown && valueRef.current) {
        sfx.diceLand();
        setFace(valueRef.current);
        pos.current.angle = Math.round(m.angle / 90) * 90;
        paint();
        motion.current = null;
        setMoving(false);
        onSettled();
        return;
      }
      if (settled && !m.resultKnown && !m.still) { m.vx += (Math.random() - 0.5) * 2; m.vy += (Math.random() - 0.5) * 2; } // keep shaking while we wait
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
    // someone else rolled: spin beside their name, or run over the board if they threw it by hand
    const { x: sx, y: sy } = anchor(rollerColor);
    if (!flick) { startMotion(sx, sy, 0, 0, true, true); return; }
    const c = center();
    const k = 0.075 + Math.random() * 0.03;
    startMotion(sx, sy, (c.x - sx) * k + (Math.random() - 0.5) * 4, (c.y - sy) * k + (Math.random() - 0.5) * 4, true);
  }, [rollsKey]);

  // shortly after it has settled, go back beside whoever throws next so it never hides a piece
  useEffect(() => {
    if (moving || atRest) return;
    const t = setTimeout(() => {
      const el = die.current;
      if (!el) return;
      el.style.transition = "transform .45s ease";
      pos.current = { ...anchor(), angle: 0 };
      paint();
      setAtRest(true);
    }, wasStill.current ? 350 : 900); // spun beside a name: nothing on the board to read, so move on sooner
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
    const p0 = local(e);
    drag.current = { id: e.pointerId, x0: p0.x, y0: p0.y, pts: [p0] };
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
      const home = anchor();
      if (Math.hypot(now.x - d.x0, now.y - d.y0) < 16) {
        // just a tap (even if the die was still on its way over): spin beside my name
        pos.current = { ...home, angle: pos.current.angle };
        startMotion(home.x, home.y, 0, 0, false, true);
        onThrow(false);
        return;
      }
      // carried away and let go: a gentle toss onto the board
      const c = center();
      const a = Math.atan2(c.y - pos.current.y, c.x - pos.current.x) + (Math.random() - 0.5) * 0.8, v = 12 + Math.random() * 5;
      vx = Math.cos(a) * v; vy = Math.sin(a) * v;
    } else if (speed > 30) { vx *= 30 / speed; vy *= 30 / speed; }
    startMotion(pos.current.x, pos.current.y, vx, vy, false);
    onThrow(true);
  };

  return (
    <div ref={wrap} className="dice-layer">
      <div ref={die} className={`throw-die ${canThrow && !moving ? "ready" : ""}`} style={{ ["--pip" as string]: color }}
        onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}
        role="button" aria-label={canThrow ? t("Swipe or tap to throw the dice") : t("Dice {n}", { n: face })}>
        <span className="face">{Array.from({ length: 9 }, (_, i) => <i key={i} className={PIPS[face].includes(i) ? "on" : ""} />)}</span>
      </div>
    </div>
  );
}
