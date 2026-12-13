// App language. English now; Bangla is kept ready in locales/bn.ts for a later EN/BN switch.
// Write every text as t("English text"), with {name} for values: t("{n} online", { n: 3 }).
import { BN } from "./locales/bn";

export type Lang = "en" | "bn";
const saved = typeof localStorage !== "undefined" ? localStorage.getItem("lang") : null;
export const lang: Lang = saved === "bn" ? "bn" : "en";

/** Switch language (the page reloads so every screen picks it up). */
export function setLang(l: Lang) {
  localStorage.setItem("lang", l);
  location.reload();
}

export function t(en: string, vars?: Record<string, string | number>): string {
  let s = lang === "bn" ? BN[en] ?? en : en;
  if (vars) s = s.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? num(vars[k]) : m));
  return s;
}

/** Numbers in the current language's digits. */
export const num = (n: number | string) => (lang === "bn" ? String(n).replace(/\d/g, (d) => "০১২৩৪৫৬৭৮৯"[Number(d)]) : String(n));
