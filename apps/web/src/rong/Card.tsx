// A Rongberong card: colour face with numerals in the app language, or the back.
import type { CSSProperties } from "react";
import type { RongCard } from "@game/shared";
import { num, t } from "../i18n";

export const COLOR_NAME: Record<string, string> = { r: t("Red"), y: t("Yellow"), g: t("Green"), b: t("Blue") };
const SYM = { skip: "⊘", rev: "⇄", d2: `+${num(2)}`, wild: "★", w4: `+${num(4)}` };
const NAME = { skip: t("Skip"), rev: t("Reverse"), d2: `+${num(2)}`, wild: t("Wild"), w4: t("Wild +4") };
export function label(v: RongCard["v"]) {
  if (/^\d$/.test(v)) return num(v);
  return (SYM as Record<string, string>)[v] ?? v;
}
export function cardName(c: RongCard) {
  const what = /^\d$/.test(c.v) ? num(c.v) : (NAME as Record<string, string>)[c.v];
  return c.c === "w" ? what : `${COLOR_NAME[c.c]} ${what}`;
}

type Props = { card?: RongCard | null; back?: boolean; className?: string; style?: CSSProperties; onClick?: () => void; small?: boolean };

export function Card({ card, back, className = "", style, onClick, small }: Props) {
  if (back || !card) {
    return (
      <div className={`rcard back ${small ? "small" : ""} ${className}`} style={style} onClick={onClick}>
        <span className="rc-back-in"><b>{t("RB")}</b></span>
      </div>
    );
  }
  const l = label(card.v);
  return (
    <div className={`rcard c-${card.c} v-${card.v} ${small ? "small" : ""} ${className}`} style={style} onClick={onClick}>
      <span className="rc-in">
        <span className="rc-corner tl">{l}</span>
        <span className="rc-mid">
          <span className="rc-sym">{l}</span>
        </span>
        <span className="rc-corner br">{l}</span>
      </span>
    </div>
  );
}
