// Rongberong chat lines: never stored, each one floats across the table once and is gone.
import { useEffect, useState } from "react";

export type Say = { key: number; from: string; name: string; text: string; lane: number };
let list: Say[] = [];
let n = 0;
const subs = new Set<(l: Say[]) => void>();
const emit = () => subs.forEach((f) => f(list));
export const SAY_MS = 7000;

export function pushSay(m: { from: string; name: string; text: string }) {
  const key = ++n;
  list = [...list, { ...m, key, lane: key % 3 }].slice(-6);
  emit();
  setTimeout(() => { list = list.filter((x) => x.key !== key); emit(); }, SAY_MS);
}
export function useSays() {
  const [l, setL] = useState(list);
  useEffect(() => { subs.add(setL); return () => { subs.delete(setL); }; }, []);
  return l;
}
